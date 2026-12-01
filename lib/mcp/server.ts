// Servidor MCP (Streamable HTTP sin estado).
// Las credenciales y el acceso a Supabase se inyectan para probar el protocolo.
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { z } from "zod";
import { CHANNELS, validateContent, validateContentCompany } from "@/lib/content/validation";
import { mcpErrorText } from "./errors";
import { resourceMetadataUrl } from "./oauth";

export type McpRpcName =
  | "mcp_get_today"
  | "mcp_list_follow_ups"
  | "mcp_get_context"
  | "mcp_list_companies"
  | "mcp_propose_task"
  | "mcp_create_task"
  | "mcp_create_content_draft"
  | "mcp_capture_idea";

export type McpSessionRpcName = McpRpcName extends `mcp_${infer Name}` ? `mcp_session_${Name}` : never;

export type McpRpcResult = {
  data: unknown;
  error: { code?: string | null; message?: string } | null;
};

export type McpRpc = (fn: McpRpcName, args: Record<string, unknown>) => Promise<McpRpcResult>;

export type McpSessionRpc = (fn: McpSessionRpcName, args: Record<string, unknown>) => Promise<McpRpcResult>;
type OAuthAccess = { connect: (jwt: string) => Promise<McpSessionRpc | null> };
type McpContext = { can_propose?: unknown; direct_scopes?: unknown };

export const MCP_SERVER_INFO = { name: "soloandcrew", version: "0.1.0" } as const;

const TOKEN_RE = /^sc_[0-9a-f]{64}$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

// Código Postgres que lanzan las RPC mcp_* con un token no válido, vencido o revocado.
const INVALID_TOKEN = "28000";

const noStore = { "Cache-Control": "no-store" };

// Extrae el token de `Authorization: Bearer <token>`. Devuelve null si falta o
// no tiene el formato de un token personal.
export function bearerToken(header: string | null): string | null {
  const value = readBearer(header);
  return value && TOKEN_RE.test(value) ? value : null;
}

function readBearer(header: string | null) {
  return header?.match(/^Bearer\s+(\S+)\s*$/i)?.[1] ?? null;
}

export function unauthorized(metadata?: string): Response {
  return new Response(JSON.stringify({ error: "Token no válido o ausente" }), {
    status: 401,
    headers: { ...noStore, "Content-Type": "application/json", "WWW-Authenticate": metadata ? `Bearer resource_metadata="${metadata}"` : "Bearer" },
  });
}

export function methodNotAllowed(): Response {
  return new Response(JSON.stringify({ error: "Método no permitido" }), {
    status: 405,
    headers: { ...noStore, "Content-Type": "application/json", Allow: "POST" },
  });
}

// Mensajes en español: el agente los ve tal cual cuando falla la validación.
const isoDate = z
  .string({ error: "La fecha debe ser texto con formato AAAA-MM-DD." })
  .regex(DATE_RE, "Usa el formato AAAA-MM-DD.")
  .refine((s) => !Number.isNaN(Date.parse(`${s}T00:00:00Z`)), "Fecha no válida: usa una fecha real en formato AAAA-MM-DD.");

const guid = (field: string) => z.guid({ error: `${field} debe ser un ID con formato GUID; consúltalo con list_companies.` });

const title = z
  .string({ error: "El título es obligatorio y debe ser texto." })
  .trim()
  .min(1, "El título no puede estar vacío.")
  .max(200, "El título admite como máximo 200 caracteres.");

const notes = z.string({ error: "Las notas deben ser texto." }).max(2000, "Las notas admiten como máximo 2000 caracteres.");

const taskFields = {
  company_id: guid("company_id").describe("ID del cliente, disponible en list_companies."),
  title,
  due_on: z.iso.date({ error: "due_on debe ser una fecha real en formato AAAA-MM-DD." }).optional()
    .describe("Fecha de vencimiento en formato AAAA-MM-DD."),
  notes: notes.optional(),
};

const taskInput = z.strictObject(taskFields, { error: "Campo no admitido: usa company_id, title, due_on y notes." });

const contentInput = z.strictObject({
  title: z.string({ error: "El título es obligatorio y debe ser texto." }),
  body: z.string({ error: "El cuerpo debe ser texto." }).optional(),
  channel: z.enum(CHANNELS, { error: `Canal no válido. Usa uno de: ${CHANNELS.join(", ")}.` }),
  company_id: z.guid({ error: "company_id debe ser un ID con formato GUID; consúltalo con list_companies." }).optional(),
  brand_profile_id: z.guid({ error: "brand_profile_id debe ser un ID con formato GUID." }).optional(),
  planned_for: z.iso
    .datetime({ offset: true, error: "planned_for debe ser fecha y hora ISO 8601 con zona, por ejemplo 2026-12-01T09:00:00-05:00." })
    .optional()
    .describe("Fecha y hora ISO 8601 con zona."),
  timezone: z.string({ error: "La zona horaria debe ser texto." })
    .max(64, "La zona horaria admite como máximo 64 caracteres.")
    .optional()
    .describe("Zona IANA, por ejemplo America/Guayaquil."),
}, { error: "Campo no admitido: usa title, body, channel, company_id, brand_profile_id, planned_for y timezone." });

// Qué permisos directos necesitan elegir empresa (create_task la exige; el contenido la acepta).
const COMPANY_SCOPES = ["task.create_direct", "content.draft", "content.idea"] as const;

function buildServer(rpc: McpRpc, context: McpContext | null): McpServer {
  const server = new McpServer(MCP_SERVER_INFO);

  async function call(fn: McpRpcName, args: Record<string, unknown>, fallback = "No se pudieron leer los datos. Inténtalo de nuevo.") {
    const { data, error } = await rpc(fn, args);
    if (error) {
      return { isError: true, content: [{ type: "text" as const, text: mcpErrorText(error.code, fallback) }] };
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

  const scopes: unknown[] = Array.isArray(context?.direct_scopes) ? context.direct_scopes : [];
  const canPropose = context?.can_propose === true;

  // La RPC solo exige `read`; se publica cuando alguna herramienta necesita elegir empresa.
  if (canPropose || COMPANY_SCOPES.some((scope) => scopes.includes(scope))) {
    server.registerTool(
      "list_companies",
      {
        title: "Empresas visibles",
        description:
          "Devuelve el ID y el nombre de hasta 200 empresas visibles para elegir el cliente de una tarea o pieza. Solo lectura.",
        inputSchema: {},
      },
      async () => call("mcp_list_companies", {}),
    );
  }

  if (canPropose) {
    server.registerTool(
      "propose_task",
      {
        title: "Proponer tarea",
        description: "Crea una propuesta que el dueño debe aprobar en Aprobaciones. La tarea se crea al aprobarla.",
        inputSchema: taskFields,
      },
      async ({ company_id, title, due_on, notes }) => call("mcp_propose_task", {
        p_company: company_id,
        p_title: title,
        p_due_on: due_on ?? null,
        p_notes: notes ?? null,
      }, "No se pudo proponer la tarea."),
    );
  }

  if (scopes.includes("task.create_direct")) {
    server.registerTool("create_task", {
      title: "Crear tarea",
      description: "Crea una tarea directamente. No publica ni contacta a nadie.",
      inputSchema: taskInput,
    }, async ({ company_id, title, due_on, notes }) => call("mcp_create_task", {
      p_company: company_id, p_title: title, p_due_on: due_on ?? null, p_notes: notes ?? null,
    }, "No se pudo crear la tarea."));
  }

  const contentTools = [
    { name: "create_content_draft", scope: "content.draft", title: "Crear borrador", status: "borrador" },
    { name: "capture_idea", scope: "content.idea", title: "Capturar idea", status: "idea" },
  ] as const;
  for (const tool of contentTools) {
    if (!scopes.includes(tool.scope)) continue;
    server.registerTool(tool.name, {
      title: tool.title,
      description: `Crea una pieza de contenido en estado ${tool.status}. No publica ni contacta a nadie.`,
      inputSchema: contentInput,
    }, async (input) => {
      const content = validateContent({ ...input, status: tool.status }, input.timezone);
      const company = validateContentCompany(input);
      const failure = "No se pudo crear la pieza de contenido.";
      // Los errores de validación son textos fijos en español, sin datos internos.
      if (!content.ok) return { isError: true, content: [{ type: "text", text: `${failure} ${content.error}` }] };
      if (!company.ok) return { isError: true, content: [{ type: "text", text: `${failure} ${company.error}` }] };
      return call(`mcp_${tool.name}`, {
        p_title: content.value.title,
        p_body: content.value.body,
        p_channel: content.value.channel,
        p_company: company.value,
        p_brand_profile: input.brand_profile_id ?? null,
        p_planned_for: input.planned_for ?? null,
        p_timezone: input.timezone ? content.value.timezone : null,
      }, failure);
    });
  }

  return server;
}

// Atiende un POST MCP. Sin token válido: 401 con WWW-Authenticate: Bearer.
// El token se valida antes de cualquier mensaje (también `initialize` y
// `tools/list`) para que un token revocado nunca vea el servidor.
export async function handleMcpRequest(request: Request, personalRpc: McpRpc, oauth?: OAuthAccess): Promise<Response> {
  const value = readBearer(request.headers.get("authorization"));
  const personal = value !== null && TOKEN_RE.test(value);
  const metadata = !personal && oauth ? resourceMetadataUrl(request.url) : undefined;
  if (!value) return unauthorized(metadata);

  let rpc: McpRpc;
  if (personal) {
    rpc = (fn, args) => personalRpc(fn, { ...args, p_token: value });
  } else {
    if (!oauth || !/^[\w-]+\.[\w-]+\.[\w-]+$/.test(value)) return unauthorized(metadata);
    const sessionRpc = await oauth.connect(value);
    if (!sessionRpc) return unauthorized(metadata);
    rpc = (fn, args) => sessionRpc(`mcp_session_${fn.slice(4)}` as McpSessionRpcName, args);
  }

  const check = await rpc("mcp_get_context", {});
  if (check.error) {
    if (check.error.code === INVALID_TOKEN) return unauthorized(metadata);
    return new Response(JSON.stringify({ error: "Servicio no disponible" }), {
      status: 503,
      headers: { ...noStore, "Content-Type": "application/json" },
    });
  }

  // También se comprueba la revocación entre la validación y la herramienta.
  let revoked = false;
  const guardedRpc: McpRpc = async (fn, args) => {
    const result = await rpc(fn, args);
    if (result.error?.code === INVALID_TOKEN) revoked = true;
    return result;
  };

  const server = buildServer(guardedRpc, check.data as McpContext | null);
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });

  try {
    await server.connect(transport);
    const response = await transport.handleRequest(request);
    if (revoked) return unauthorized(metadata);
    const body = await response.text();
    const headers = new Headers(response.headers);
    headers.set("Cache-Control", "no-store");
    return new Response(body || null, { status: response.status, headers });
  } finally {
    await server.close().catch(() => undefined);
  }
}
