import { randomBytes } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { oauthAuthorizationId, oauthRedirect, protectedResource } from "@/lib/mcp/oauth";
import { grantOptions } from "@/lib/mcp/permissions";
import { MCP_ERROR_MESSAGES, mcpErrorText } from "@/lib/mcp/errors";
import { handleMcpRequest, type McpRpc, type McpSessionRpc } from "@/lib/mcp/server";

const personal = `sc_${randomBytes(32).toString("hex")}`;
const jwt = Array.from({ length: 3 }, () => randomBytes(12).toString("base64url")).join(".");
const endpoint = "https://example.test/api/mcp";
const company = "00000000-0000-0000-0000-000000000201";

function request(bearer: string | null, name?: string, args: Record<string, unknown> = {}) {
  const headers = new Headers({ Accept: "application/json, text/event-stream", "Content-Type": "application/json" });
  if (bearer) headers.set("Authorization", `Bearer ${bearer}`);
  return new Request(endpoint, {
    method: "POST", headers,
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: name ? "tools/call" : "tools/list",
      ...(name ? { params: { name, arguments: args } } : {}) }),
  });
}

function clients(data: object = {}) {
  const tokenRpc = vi.fn<McpRpc>().mockResolvedValue({ data, error: null });
  const sessionRpc = vi.fn<McpSessionRpc>().mockResolvedValue({ data, error: null });
  return { tokenRpc, sessionRpc, oauth: { connect: vi.fn().mockResolvedValue(sessionRpc) } };
}

async function names(response: Response): Promise<string[]> {
  const { result } = await response.json();
  return result.tools.map((tool: { name: string }) => tool.name);
}

describe("M3 descubrimiento y credenciales MCP", () => {
  it("envía el token personal solo a sus RPC y el JWT verificado solo a las de sesión", async () => {
    const { tokenRpc, sessionRpc, oauth } = clients();
    expect((await handleMcpRequest(request(personal, "get_today"), tokenRpc, oauth)).status).toBe(200);
    expect(tokenRpc).toHaveBeenLastCalledWith("mcp_get_today", { p_date: null, p_token: personal });
    expect(oauth.connect).not.toHaveBeenCalled();
    expect((await handleMcpRequest(request(jwt, "get_today"), tokenRpc, oauth)).status).toBe(200);
    expect(oauth.connect).toHaveBeenCalledWith(jwt);
    expect(sessionRpc).toHaveBeenNthCalledWith(1, "mcp_session_get_context", {});
    expect(sessionRpc).toHaveBeenLastCalledWith("mcp_session_get_today", { p_date: null });
    expect(tokenRpc).toHaveBeenCalledTimes(2);
  });

  it("anuncia el recurso protegido cuando falta la credencial o falla OAuth", async () => {
    const { tokenRpc, sessionRpc, oauth } = clients();
    sessionRpc.mockResolvedValue({ data: null, error: { code: "28000" } });
    for (const token of [null, jwt]) {
      const response = await handleMcpRequest(request(token), tokenRpc, oauth);
      expect(response.status).toBe(401);
      expect(response.headers.get("WWW-Authenticate"))
        .toBe('Bearer resource_metadata="https://example.test/.well-known/oauth-protected-resource"');
    }
  });

  it("publica los metadatos RFC 9728", () => {
    expect(protectedResource("https://example.test/.well-known/oauth-protected-resource", "https://db.example.test")).toEqual({
      resource: endpoint, authorization_servers: ["https://db.example.test/auth/v1"], bearer_methods_supported: ["header"],
    });
  });

  it.each(["https://claude.ai.evil.com/", "https://claude.ai@evil.test/", "http://claude.com/", "https://x.claude.ai/"])(
    "rechaza un destino fuera de la lista fija: %s", (url) => expect(oauthRedirect(url)).toBeNull(),
  );
  it.each(["https://claude.ai/callback", "https://claude.com/callback", "http://localhost:5450/callback"])(
    "permite un destino de la lista fija: %s", (url) => expect(oauthRedirect(url)?.href).toBe(url),
  );

  it("acepta el identificador opaco de Auth como un segmento de URL", () => {
    const id = "a".repeat(32);
    expect(oauthAuthorizationId(id)).toBe(id);
    for (const invalid of [undefined, "", "../otro", "abc%2Fotro", "abc?otro", "a".repeat(513)]) {
      expect(oauthAuthorizationId(invalid)).toBeNull();
    }
  });

  it("parte con todos los permisos opcionales apagados y lee solo las casillas marcadas", () => {
    const data = new FormData();
    expect(grantOptions(data)).toEqual({ p_can_propose: false, p_create_task: false, p_create_draft: false, p_capture_idea: false });
    data.set("p_create_draft", "on");
    expect(grantOptions(data)).toEqual({ p_can_propose: false, p_create_task: false, p_create_draft: true, p_capture_idea: false });
  });

  it.each([
    [{}, []],
    [{ can_propose: true }, ["list_companies", "propose_task"]],
    [{ direct_scopes: ["task.create_direct"] }, ["list_companies", "create_task"]],
    [{ direct_scopes: ["content.draft"] }, ["list_companies", "create_content_draft"]],
    [{ direct_scopes: ["content.idea"] }, ["list_companies", "capture_idea"]],
    [{ direct_scopes: ["otro.scope"] }, []],
    [{ can_propose: true, direct_scopes: ["task.create_direct", "content.draft", "content.idea"] },
      ["list_companies", "propose_task", "create_task", "create_content_draft", "capture_idea"]],
  ] as const)("publica solo las herramientas concedidas", async (context, extra) => {
    const { tokenRpc, oauth } = clients(context);
    expect(await names(await handleMcpRequest(request(jwt), tokenRpc, oauth)))
      .toEqual(["get_today", "list_follow_ups", "get_context", ...extra]);
  });

  it("rechaza estados enviados por el cliente y oculta errores internos de una acción directa", async () => {
    const { tokenRpc, sessionRpc, oauth } = clients({ direct_scopes: ["content.draft", "task.create_direct"] });
    const invalid = await handleMcpRequest(request(jwt, "create_content_draft", {
      title: "Borrador", channel: "linkedin", status: "publicado",
    }), tokenRpc, oauth);
    expect((await invalid.json()).result.isError).toBe(true);
    expect(sessionRpc).toHaveBeenCalledTimes(1);
    sessionRpc.mockResolvedValueOnce({ data: { direct_scopes: ["task.create_direct"] }, error: null })
      .mockResolvedValueOnce({ data: null, error: { code: "42501", message: "Detalle interno" } });
    const denied = await handleMcpRequest(request(jwt, "create_task", { title: "Tarea", company_id: company }), tokenRpc, oauth);
    const body = await denied.json();
    expect(body.result).toEqual({ isError: true, content: [{ type: "text", text: MCP_ERROR_MESSAGES["42501"] }] });
    expect(JSON.stringify(body)).not.toContain("Detalle interno");
  });

  it("con solo «crear tareas» lista empresas sin proponer y list_companies llama a la RPC de lectura", async () => {
    const { tokenRpc, sessionRpc, oauth } = clients({ can_propose: false, direct_scopes: ["task.create_direct"] });
    const tools = await names(await handleMcpRequest(request(jwt), tokenRpc, oauth));
    expect(tools).toContain("list_companies");
    expect(tools).toContain("create_task");
    expect(tools).not.toContain("propose_task");
    expect((await handleMcpRequest(request(jwt, "list_companies"), tokenRpc, oauth)).status).toBe(200);
    expect(sessionRpc).toHaveBeenLastCalledWith("mcp_session_list_companies", {});
  });

  it("traduce el SQLSTATE de las RPC sin filtrar detalles internos", async () => {
    const { tokenRpc, sessionRpc, oauth } = clients({ direct_scopes: ["task.create_direct", "content.idea"] });
    const leak = "duplicate key value violates unique constraint \"task_pkey\" Key (id)=(1234)";
    for (const [code, text] of [
      ["42501", MCP_ERROR_MESSAGES["42501"]],
      ["22023", MCP_ERROR_MESSAGES["22023"]],
      ["23505", "No se pudo crear la tarea."],
      [null, "No se pudo crear la tarea."],
    ] as const) {
      sessionRpc.mockResolvedValueOnce({ data: { direct_scopes: ["task.create_direct"] }, error: null })
        .mockResolvedValueOnce({ data: null, error: { code, message: leak } });
      const body = await (await handleMcpRequest(request(jwt, "create_task", { title: "Tarea", company_id: company }), tokenRpc, oauth)).json();
      expect(body.result).toEqual({ isError: true, content: [{ type: "text", text }] });
      expect(JSON.stringify(body)).not.toMatch(/task_pkey|1234|duplicate/);
    }
    sessionRpc.mockResolvedValueOnce({ data: { direct_scopes: ["content.idea"] }, error: null })
      .mockResolvedValueOnce({ data: null, error: { code: "22023", message: leak } });
    const idea = await (await handleMcpRequest(request(jwt, "capture_idea", { title: "Idea", channel: "linkedin" }), tokenRpc, oauth)).json();
    expect(idea.result.content[0].text).toBe(MCP_ERROR_MESSAGES["22023"]);
  });

  it("mapea los códigos con una función pura", () => {
    expect(mcpErrorText("42501", "x")).toBe(MCP_ERROR_MESSAGES["42501"]);
    expect(mcpErrorText("22023", "x")).toBe(MCP_ERROR_MESSAGES["22023"]);
    for (const code of ["28000", "P0001", "toString", "__proto__", "", null, undefined]) expect(mcpErrorText(code, "genérico")).toBe("genérico");
    for (const text of Object.values(MCP_ERROR_MESSAGES)) expect(text).not.toMatch(/[A-Za-z_]+\.[A-Za-z_]+|SQL|Postgres/);
  });

  it("explica en español los argumentos no válidos", async () => {
    const { tokenRpc, sessionRpc, oauth } = clients({ direct_scopes: ["task.create_direct", "content.draft"] });
    const cases: [string, Record<string, unknown>, RegExp][] = [
      ["create_task", { title: "Tarea", company_id: "no-es-guid" }, /company_id debe ser un ID con formato GUID/],
      ["create_task", { title: "", company_id: company }, /El título no puede estar vacío/],
      ["create_task", { title: "a".repeat(201), company_id: company }, /máximo 200 caracteres/],
      ["create_task", { title: "Tarea", company_id: company, due_on: "01/12/2026" }, /AAAA-MM-DD/],
      ["create_task", { title: "Tarea", company_id: company, notes: "a".repeat(2001) }, /máximo 2000 caracteres/],
      ["create_content_draft", { title: "Pieza", channel: "fax" }, /Canal no válido/],
      ["get_today", { date: "2026-13-45" }, /AAAA-MM-DD/],
    ];
    for (const [name, args, message] of cases) {
      sessionRpc.mockResolvedValueOnce({ data: { direct_scopes: ["task.create_direct", "content.draft"] }, error: null });
      const { result } = await (await handleMcpRequest(request(jwt, name, args), tokenRpc, oauth)).json();
      expect(result.isError).toBe(true);
      expect(result.content[0].text).toMatch(message);
    }
    expect(sessionRpc.mock.calls.every(([fn]) => fn === "mcp_session_get_context")).toBe(true);
  });
});
