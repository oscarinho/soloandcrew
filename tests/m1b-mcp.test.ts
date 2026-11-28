// M1b — Servidor MCP de solo lectura. Unitarias de lib/mcp/server.ts con `rpc`
// simulado; la integración corre contra el Supabase local del job `db` (estilo N4).
import { createHmac } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  claudeMcpAddCommand,
  grantState,
  validateTokenDays,
  validateTokenName,
} from "@/lib/mcp/connections";
import { bearerToken, handleMcpRequest, type McpRpc, type McpRpcName } from "@/lib/mcp/server";

const TOKEN = `sc_${"ab".repeat(32)}`;
const URL_MCP = "http://localhost/api/mcp";

let nextId = 1;
function mcpRequest(method: string, params: Record<string, unknown> = {}, token: string | null = TOKEN): Request {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Accept: "application/json, text/event-stream",
  };
  if (token) headers.Authorization = `Bearer ${token}`;
  return new Request(URL_MCP, {
    method: "POST",
    headers,
    body: JSON.stringify({ jsonrpc: "2.0", id: nextId++, method, params }),
  });
}

const initParams = {
  protocolVersion: "2025-06-18",
  capabilities: {},
  clientInfo: { name: "prueba", version: "1.0.0" },
};

type Call = { fn: McpRpcName; args: Record<string, unknown> };

function fakeRpc(impl?: (fn: McpRpcName, args: Record<string, unknown>) => Awaited<ReturnType<McpRpc>>) {
  const calls: Call[] = [];
  const rpc: McpRpc = async (fn, args) => {
    calls.push({ fn, args });
    return impl ? impl(fn, args) : { data: { fn }, error: null };
  };
  return { rpc, calls };
}

describe("M1b lib/mcp/server", () => {
  it("sin token responde 401 con WWW-Authenticate: Bearer y no llama a la RPC", async () => {
    const { rpc, calls } = fakeRpc();
    const res = await handleMcpRequest(mcpRequest("initialize", initParams, null), rpc);
    expect(res.status).toBe(401);
    expect(res.headers.get("WWW-Authenticate")).toBe("Bearer");
    expect(calls).toHaveLength(0);
  });

  it("token con formato inválido responde 401", async () => {
    const { rpc, calls } = fakeRpc();
    const res = await handleMcpRequest(mcpRequest("initialize", initParams, "otro"), rpc);
    expect(res.status).toBe(401);
    expect(calls).toHaveLength(0);
  });

  it("initialize devuelve serverInfo", async () => {
    const { rpc } = fakeRpc();
    const res = await handleMcpRequest(mcpRequest("initialize", initParams), rpc);
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    const body = await res.json();
    expect(body.result.serverInfo.name).toBe("soloandcrew");
    expect(body.result.capabilities.tools).toBeDefined();
  });

  it("tools/list lista las 3 herramientas", async () => {
    const { rpc } = fakeRpc();
    const res = await handleMcpRequest(mcpRequest("tools/list"), rpc);
    expect(res.status).toBe(200);
    const body = await res.json();
    const names = body.result.tools.map((t: { name: string }) => t.name).sort();
    expect(names).toEqual(["get_context", "get_today", "list_follow_ups"]);
    for (const t of body.result.tools) expect(t.description).toBeTruthy();
  });

  it("tools/call get_today pasa el token y la fecha y devuelve el contenido", async () => {
    const payload = { date: "2026-11-28", tasks: [{ id: "t1", title: "Llamar a Ana" }] };
    const { rpc, calls } = fakeRpc((fn) =>
      fn === "mcp_get_today" ? { data: payload, error: null } : { data: {}, error: null },
    );
    const res = await handleMcpRequest(
      mcpRequest("tools/call", { name: "get_today", arguments: { date: "2026-11-28" } }),
      rpc,
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.result.isError).toBeFalsy();
    expect(JSON.parse(body.result.content[0].text)).toEqual(payload);
    const call = calls.find((c) => c.fn === "mcp_get_today");
    expect(call?.args).toEqual({ p_token: TOKEN, p_date: "2026-11-28" });
  });

  it("list_follow_ups y get_context llaman a su RPC con el token", async () => {
    const { rpc, calls } = fakeRpc();
    await handleMcpRequest(mcpRequest("tools/call", { name: "list_follow_ups", arguments: {} }), rpc);
    await handleMcpRequest(mcpRequest("tools/call", { name: "get_context", arguments: {} }), rpc);
    expect(calls.find((c) => c.fn === "mcp_list_follow_ups")?.args).toEqual({ p_token: TOKEN, p_due_before: null });
    expect(calls.filter((c) => c.fn === "mcp_get_context").every((c) => c.args.p_token === TOKEN)).toBe(true);
  });

  it("una fecha mal formada no llega a la RPC", async () => {
    const { rpc, calls } = fakeRpc();
    const res = await handleMcpRequest(
      mcpRequest("tools/call", { name: "get_today", arguments: { date: "mañana" } }),
      rpc,
    );
    const body = await res.json();
    expect(body.result?.isError ?? body.error).toBeTruthy();
    expect(calls.some((c) => c.fn === "mcp_get_today")).toBe(false);
  });

  it("un error 28000 de la RPC se convierte en 401", async () => {
    const { rpc } = fakeRpc(() => ({ data: null, error: { code: "28000", message: "Token no válido" } }));
    const res = await handleMcpRequest(mcpRequest("initialize", initParams), rpc);
    expect(res.status).toBe(401);
    expect(res.headers.get("WWW-Authenticate")).toBe("Bearer");
  });

  it("un 28000 en la herramienta (token revocado tras validar) también es 401", async () => {
    const { rpc } = fakeRpc((fn) =>
      fn === "mcp_get_today"
        ? { data: null, error: { code: "28000", message: "Token no válido" } }
        : { data: {}, error: null },
    );
    const res = await handleMcpRequest(mcpRequest("tools/call", { name: "get_today", arguments: {} }), rpc);
    expect(res.status).toBe(401);
  });

  it("otro error de la RPC en una herramienta vuelve como isError sin detalles internos", async () => {
    const { rpc } = fakeRpc((fn) =>
      fn === "mcp_get_today" ? { data: null, error: { code: "XX000", message: "detalle interno" } } : { data: {}, error: null },
    );
    const res = await handleMcpRequest(mcpRequest("tools/call", { name: "get_today", arguments: {} }), rpc);
    const body = await res.json();
    expect(body.result.isError).toBe(true);
    expect(body.result.content[0].text).not.toContain("detalle interno");
  });

  it("bearerToken solo acepta Bearer sc_ + 64 hex", () => {
    expect(bearerToken(`Bearer ${TOKEN}`)).toBe(TOKEN);
    expect(bearerToken(`bearer ${TOKEN}`)).toBe(TOKEN);
    expect(bearerToken(TOKEN)).toBeNull();
    expect(bearerToken("Bearer sc_123")).toBeNull();
    expect(bearerToken(null)).toBeNull();
  });
});

describe("M1b lib/mcp/connections", () => {
  it("valida nombre y días", () => {
    expect(validateTokenName("  Portátil ")).toEqual({ ok: true, value: "Portátil" });
    expect(validateTokenName("").ok).toBe(false);
    expect(validateTokenName("x".repeat(81)).ok).toBe(false);
    expect(validateTokenDays("90")).toEqual({ ok: true, value: 90 });
    expect(validateTokenDays("0").ok).toBe(false);
    expect(validateTokenDays("366").ok).toBe(false);
    expect(validateTokenDays("1.5").ok).toBe(false);
    expect(validateTokenDays(null).ok).toBe(false);
  });

  it("arma el comando de Claude Code y el estado del token", () => {
    expect(claudeMcpAddCommand(TOKEN)).toBe(
      `claude mcp add --transport http soloandcrew https://soloandcrew.vercel.app/api/mcp --header "Authorization: Bearer ${TOKEN}"`,
    );
    const now = new Date("2026-11-28T12:00:00Z");
    expect(grantState({ revoked_at: null, expires_at: "2026-12-01T00:00:00Z" }, now)).toBe("activo");
    expect(grantState({ revoked_at: null, expires_at: "2026-11-01T00:00:00Z" }, now)).toBe("vencido");
    expect(grantState({ revoked_at: "2026-11-02T00:00:00Z", expires_at: null }, now)).toBe("revocado");
  });
});

// ---------------------------------------------------------------------------
// Integración: handler real (app/api/mcp/route.ts) con un token de create_personal_token.
// ---------------------------------------------------------------------------

const env = {
  url: process.env.SUPABASE_TEST_URL ?? "",
  anonKey: process.env.SUPABASE_TEST_ANON_KEY ?? "",
  serviceKey: process.env.SUPABASE_TEST_SERVICE_ROLE_KEY ?? "",
  jwtSecret: process.env.SUPABASE_TEST_JWT_SECRET ?? "",
};
const hasDb = Boolean(env.url && env.anonKey && env.serviceKey && env.jwtSecret);

// IDs fijos de supabase/seed.sql
const WS = "00000000-0000-0000-0000-0000000000b1";
const OWNER = "00000000-0000-0000-0000-0000000000a1";

function signJwt(sub: string): string {
  const b64 = (s: string) => Buffer.from(s).toString("base64url");
  const now = Math.floor(Date.now() / 1000);
  const header = b64(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const payload = b64(
    JSON.stringify({ sub, role: "authenticated", aud: "authenticated", iat: now, exp: now + 3600 }),
  );
  const signature = createHmac("sha256", env.jwtSecret).update(`${header}.${payload}`).digest("base64url");
  return `${header}.${payload}.${signature}`;
}

const noSession = { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false };

describe.skipIf(!hasDb)("M1b handler MCP con token real", () => {
  let admin: SupabaseClient;
  let POST: (request: Request) => Promise<Response>;
  let token = "";
  let grantId = "";

  beforeAll(async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = env.url;
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = env.anonKey;
    ({ POST } = await import("@/app/api/mcp/route"));

    admin = createClient(env.url, env.serviceKey, { auth: noSession });
    const owner = createClient(env.url, env.anonKey, {
      auth: noSession,
      global: { headers: { Authorization: `Bearer ${signJwt(OWNER)}` } },
    });
    const name = `m1b-${Date.now()}`;
    const { data, error } = await owner.rpc("create_personal_token", { p_workspace: WS, p_name: name, p_days: 1 });
    expect(error).toBeNull();
    token = data as string;
    const g = await admin.from("agent_grant").select("id").eq("workspace_id", WS).eq("name", name).single();
    grantId = g.data!.id as string;
  });

  afterAll(async () => {
    if (grantId) await admin.from("agent_grant").update({ revoked_at: new Date().toISOString() }).eq("id", grantId);
  });

  it("initialize, tools/list y tools/call responden según el protocolo", async () => {
    const init = await POST(mcpRequest("initialize", initParams, token));
    expect(init.status).toBe(200);
    expect((await init.json()).result.serverInfo.name).toBe("soloandcrew");

    const list = await POST(mcpRequest("tools/list", {}, token));
    expect((await list.json()).result.tools).toHaveLength(3);

    const call = await POST(mcpRequest("tools/call", { name: "get_today", arguments: { date: "2026-11-28" } }, token));
    const body = await call.json();
    expect(body.result.isError).toBeFalsy();
    const today = JSON.parse(body.result.content[0].text);
    expect(today.date).toBe("2026-11-28");
    expect(Array.isArray(today.tasks)).toBe(true);

    const ctx = await POST(mcpRequest("tools/call", { name: "get_context", arguments: {} }, token));
    expect(JSON.parse((await ctx.json()).result.content[0].text).role).toBe("owner");
  });

  it("un token revocado devuelve 401", async () => {
    const { error } = await admin
      .from("agent_grant")
      .update({ revoked_at: new Date().toISOString() })
      .eq("id", grantId);
    expect(error).toBeNull();
    const res = await POST(mcpRequest("tools/list", {}, token));
    expect(res.status).toBe(401);
    expect(res.headers.get("WWW-Authenticate")).toBe("Bearer");
  });
});
