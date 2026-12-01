import { createClient } from "@supabase/supabase-js";
import { handleMcpRequest, methodNotAllowed, type McpSessionRpc } from "@/lib/mcp/server";
import { getSupabaseEnv } from "@/lib/supabase/env";
import type { Database } from "@/lib/supabase/types";

function supabaseClient(jwt?: string) {
  const { url, anonKey } = getSupabaseEnv();
  return createClient<Database>(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: jwt ? { headers: { Authorization: `Bearer ${jwt}` } } : undefined,
  });
}

async function connectOAuth(jwt: string): Promise<McpSessionRpc | null> {
  const supabase = supabaseClient(jwt);
  const { data, error } = await supabase.auth.getClaims(jwt);
  if (error || typeof data?.claims.client_id !== "string" || !data.claims.client_id) return null;
  return async (fn, args) => supabase.rpc(fn, args as never);
}

export async function POST(request: Request): Promise<Response> {
  const personal = supabaseClient();
  return handleMcpRequest(request, async (fn, args) => personal.rpc(fn, args as never), { connect: connectOAuth });
}

export function GET(): Response {
  return methodNotAllowed();
}

export function DELETE(): Response {
  return methodNotAllowed();
}
