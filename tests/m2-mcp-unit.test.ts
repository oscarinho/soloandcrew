import { randomBytes } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { MCP_ERROR_MESSAGES } from "@/lib/mcp/errors";
import { handleMcpRequest, type McpRpc } from "@/lib/mcp/server";

const token = `sc_${randomBytes(32).toString("hex")}`;
const company = "00000000-0000-0000-0000-000000000201";

function request(method: string, params: Record<string, unknown> = {}) {
  return new Request("http://localhost/api/mcp", {
    method: "POST",
    headers: {
      Accept: "application/json, text/event-stream",
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
}

function setup(canPropose = true) {
  const rpc = vi.fn<McpRpc>(async (fn) => ({
    data: fn === "mcp_get_context" ? { can_propose: canPropose } : "propuesta-de-prueba",
    error: null,
  }));
  const propose = (args: Record<string, unknown>) => handleMcpRequest(request("tools/call", {
    name: "propose_task",
    arguments: { company_id: company, title: "Preparar reporte", ...args },
  }), rpc);
  return { rpc, propose };
}

describe("M2 herramientas MCP", () => {
  it("ofrece cinco herramientas y consulta las empresas con el token", async () => {
    const { rpc } = setup();
    const res = await handleMcpRequest(request("tools/list"), rpc);
    const { result } = await res.json();
    expect(result.tools.map((tool: { name: string }) => tool.name).sort()).toEqual([
      "get_context", "get_today", "list_companies", "list_follow_ups", "propose_task",
    ]);
    await handleMcpRequest(request("tools/call", { name: "list_companies", arguments: {} }), rpc);
    expect(rpc).toHaveBeenCalledWith("mcp_list_companies", { p_token: token });
  });

  it.each([{ title: "   " }, { due_on: "mañana" }, { due_on: "2026-02-30" }])(
    "rechaza datos inválidos antes de llamar a la RPC: %j",
    async (args) => {
      const { rpc, propose } = setup();
      const { result } = await (await propose(args)).json();
      expect(result.isError).toBe(true);
      expect(rpc).toHaveBeenCalledTimes(1);
    },
  );

  it("pasa los parámetros normalizados y envía null para los opcionales omitidos", async () => {
    const { rpc, propose } = setup();
    const res = await propose({ title: "  Preparar reporte  ", due_on: "2026-11-30", notes: "Revisar totales" });
    const { result } = await res.json();
    expect(result.isError).toBeFalsy();
    expect(JSON.parse(result.content[0].text)).toBe("propuesta-de-prueba");
    expect(rpc).toHaveBeenLastCalledWith("mcp_propose_task", {
      p_token: token, p_company: company, p_title: "Preparar reporte", p_due_on: "2026-11-30", p_notes: "Revisar totales",
    });
    await propose({});
    expect(rpc).toHaveBeenLastCalledWith("mcp_propose_task", {
      p_token: token, p_company: company, p_title: "Preparar reporte", p_due_on: null, p_notes: null,
    });
  });

  it("responde con un error genérico si falla la RPC", async () => {
    const { rpc, propose } = setup();
    rpc.mockResolvedValueOnce({ data: { can_propose: true }, error: null })
      .mockResolvedValueOnce({ data: null, error: { code: "42501", message: "Detalle interno" } });
    const { result } = await (await propose({})).json();
    expect(result).toEqual({ isError: true, content: [{ type: "text", text: MCP_ERROR_MESSAGES["42501"] }] });
  });

  it("rechaza propose_task con un token de solo lectura", async () => {
    const { rpc, propose } = setup(false);
    const { result } = await (await propose({})).json();
    expect(result.isError).toBe(true);
    expect(rpc).toHaveBeenCalledTimes(1);
  });
});
