import { NextResponse, type NextRequest } from "next/server";
import { safeNextPath } from "@/lib/auth/redirect";
import { ensureWorkspace } from "@/lib/auth/workspace";
import { createClient } from "@/lib/supabase/server";

function toLogin(request: NextRequest, message: string) {
  const url = new URL("/login", request.url);
  url.searchParams.set("error", message);
  return NextResponse.redirect(url);
}

// Callback de Supabase Auth (PKCE): canjea el código por la sesión y, en el
// primer login, crea workspace + membership owner.
export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code");
  const next = safeNextPath(request.nextUrl.searchParams.get("next"));
  if (!code) return toLogin(request, "Falta el código de acceso.");

  const supabase = await createClient();
  const { data, error } = await supabase.auth.exchangeCodeForSession(code);
  if (error || !data.user) return toLogin(request, "No se pudo completar el inicio de sesión.");

  const ws = await ensureWorkspace(supabase, data.user);
  if (!ws.ok) return toLogin(request, ws.error);

  return NextResponse.redirect(new URL(next, request.url));
}
