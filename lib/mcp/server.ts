// Servidor MCP (Streamable HTTP sin estado).
// La lógica no toca la red: recibe una función `rpc` que llama a las RPC mcp_*
// con el token del agente. Así se prueba con un `rpc` simulado.
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { z } from "zod";

export type McpRpcName =
  | "mcp_get_today"
  | "mcp_list_follow_ups"
  | "mcp_get_context"
  | "mcp_list_companies"
  | "mcp_propose_task";

export type McpRpcResult = {
  data: unknown;
  error: { code?: string | null; message?: string } | null;
};

export type McpRpc = (fn: McpRpcName, args: Record<string, unknown>) => Promise<McpRpcResult>;

export const MCP_SERVER_INFO = { name: "soloandcrew", version: "0.1.0" } as const;

const TOKEN_RE = /^sc_[0-9a-f]{64}$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

// Código Postgres que lanzan las RPC mcp_* con un token no válido, vencido o revocado.
const INVALID_TOKEN = "28000";

const noStore = { "Cache-Control": "no-store" };

// Extrae el token de `Authorization: Bearer <token>`. Devuelve null si falta o
// no tiene el formato de un token personal.
export function bearerToken(header: string | null): string | null {
  if (!header) return null;
  const match = /^Bearer\s+(\S+)\s*$/i.exec(header);
  if (!match) return null;
  return TOKEN_RE.test(match[1]) ? match[1] : null;
}

export function unauthorized(): Response {
  return new Response(JSON.stringify({ error: "Token no válido o ausente" }), {
    status: 401,
    headers: { ...noStore, "Content-Type": "application/json", "WWW-Authenticate": "Bearer" },
  });
}

export function methodNotAllowed(): Response {
  return new Response(JSON.stringify({ error: "Método no permitido" }), {
    status: 405,
    headers: { ...noStore, "Content-Type": "application/json", Allow: "POST" },
  });
}

const isoDate = z
  .string()
  .regex(DATE_RE, "Usa el formato AAAA-MM-DD")
  .refine((s) => !Number.isNaN(Date.parse(`${s}T00:00:00Z`)), "Fecha no válida");

function buildServer(token: string, rpc: McpRpc, canPropose: boolean): McpServer {
  const server = new McpServer(MCP_SERVER_INFO);

  async function call(fn: McpRpcName, args: Record<string, unknown>) {
    const { data, error } = await rpc(fn, { p_token: token, ...args });
    if (error) {
      const text = fn === "mcp_propose_task"
        ? "No se pudo proponer la tarea."
        : "No se pudieron leer los datos. Inténtalo de nuevo.";
      return { isError: true, content: [{ type: "text" as const, text }] };
    }
    return { content: [{ type: "text" as const, text: JSON.stringify(data) }] };
  }

  server.registerTool(
    "get_today",
    {
      title: "Qué tengo hoy",
      description:
        "Devuelve las tareas pendientes para hoy y las atrasadas que puedes ver en tu espacio de Solo & Crew. " +
        "Sin fecha usa el día de hoy en tu zona horaria; con `date` (AAAA-MM-DD) usa ese día. Solo lectura.",
      inputSchema: { date: isoDate.optional().describe("Día a consultar, AAAA-MM-DD. Por defecto, hoy.") },
    },
    async ({ date }) => call("mcp_get_today", { p_date: date ?? null }),
  );

  server.registerTool(
    "list_follow_ups",
    {
      title: "Mis seguimientos",
      description:
        "Lista los seguimientos pendientes (tareas ligadas a un contacto u oportunidad) con vencimiento hasta " +
        "`due_before` (AAAA-MM-DD, incluido). Por defecto, hasta dentro de 7 días. Solo lectura.",
      inputSchema: {
        due_before: isoDate.optional().describe("Fecha límite incluida, AAAA-MM-DD. Por defecto, hoy + 7 días."),
      },
    },
    async ({ due_before }) => call("mcp_list_follow_ups", { p_due_before: due_before ?? null }),
  );

  server.registerTool(
    "get_context",
    {
      title: "Contexto del espacio",
      description:
        "Devuelve el nombre del espacio, tu nombre, tu rol, tu zona horaria y cuántas oportunidades abiertas " +
        "hay por etapa, más la voz de marca aprobada (brand_voice, null si no hay). Úsalo para orientarte " +
        "antes de otras consultas. Solo lectura.",
      inputSchema: {},
    },
    async () => call("mcp_get_context", {}),
  );

  if (!canPropose) return server;

  server.registerTool(
    "list_companies",
    {
      title: "Empresas visibles",
      description: "Devuelve el ID y el nombre de hasta 200 empresas visibles para elegir el cliente de una propuesta.",
      inputSchema: {},
    },
    async () => call("mcp_list_companies", {}),
  );

  server.registerTool(
    "propose_task",
    {
      title: "Proponer tarea",
      description: "Crea una propuesta que el dueño debe aprobar en Aprobaciones. La tarea se crea al aprobarla.",
      inputSchema: {
        company_id: z.guid().describe("ID del cliente, disponible en list_companies."),
        title: z.string().trim().min(1).max(200),
        due_on: z.iso.date().optional().describe("Fecha de vencimiento en formato AAAA-MM-DD."),
        notes: z.string().max(2000).optional(),
      },
    },
    async ({ company_id, title, due_on, notes }) => call("mcp_propose_task", {
      p_company: company_id,
      p_title: title,
      p_due_on: due_on ?? null,
      p_notes: notes ?? null,
    }),
  );

  return server;
}

// Atiende un POST MCP. Sin token válido: 401 con WWW-Authenticate: Bearer.
// El token se valida antes de cualquier mensaje (también `initialize` y
// `tools/list`) para que un token revocado nunca vea el servidor.
export async function handleMcpRequest(request: Request, rpc: McpRpc): Promise<Response> {
  const token = bearerToken(request.headers.get("authorization"));
  if (!token) return unauthorized();

  const check = await rpc("mcp_get_context", { p_token: token });
  if (check.error) {
    if (check.error.code === INVALID_TOKEN) return unauthorized();
    return new Response(JSON.stringify({ error: "Servicio no disponible" }), {
      status: 503,
      headers: { ...noStore, "Content-Type": "application/json" },
    });
  }

  // Si el token se revoca entre la validación y la herramienta, también 401.
  let revoked = false;
  const guardedRpc: McpRpc = async (fn, args) => {
    const result = await rpc(fn, args);
    if (result.error?.code === INVALID_TOKEN) revoked = true;
    return result;
  };

  const canPropose = (check.data as { can_propose?: unknown } | null)?.can_propose === true;
  const server = buildServer(token, guardedRpc, canPropose);
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });

  try {
    await server.connect(transport);
    const response = await transport.handleRequest(request);
    if (revoked) return unauthorized();
    const body = await response.text();
    const headers = new Headers(response.headers);
    headers.set("Cache-Control", "no-store");
    return new Response(body || null, { status: response.status, headers });
  } finally {
    await server.close().catch(() => undefined);
  }
}
