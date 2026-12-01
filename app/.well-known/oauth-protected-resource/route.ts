import { protectedResource } from "@/lib/mcp/oauth";
import { getSupabaseEnv } from "@/lib/supabase/env";

export function GET(request: Request) {
  const { url } = getSupabaseEnv();
  return Response.json(protectedResource(request.url, url), { headers: { "Cache-Control": "no-store" } });
}
