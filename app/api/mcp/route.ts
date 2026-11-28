// M1b — Endpoint MCP de solo lectura: POST /api/mcp con Authorization: Bearer <token>.
// Cliente de Supabase con la anon key pública, sin sesión ni cookies: el token
// personal es la credencial y las RPC mcp_* aplican la visibilidad del miembro.
import { createClient } from "@supabase/supabase-js";
import { handleMcpRequest, methodNotAllowed, type McpRpc } from "@/lib/mcp/server";
import { getSupabaseEnv } from "@/lib/supabase/env";
import type { Database } from "@/lib/supabase/types";

// Runtime Node.js por defecto: `export const runtime` no es compatible con
// cacheComponents. Sin caché: es POST y la respuesta lleva Cache-Control: no-store.

function rpcClient(): McpRpc {
  const { url, anonKey } = getSupabaseEnv();
  const supabase = createClient<Database>(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  return async (fn, args) => {
    const { data, error } = await supabase.rpc(fn, args as never);
    return { data, error: error ? { code: error.code, message: error.message } : null };
  };
}

export async function POST(request: Request): Promise<Response> {
  return handleMcpRequest(request, rpcClient());
}

export function GET(): Response {
  return methodNotAllowed();
}

export function DELETE(): Response {
  return methodNotAllowed();
}
