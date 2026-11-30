import { NextResponse, type NextRequest } from "next/server";
import { safeNextPath } from "@/lib/auth/redirect";
import { ensureWorkspace } from "@/lib/auth/workspace";
import { isInvitationPath } from "@/lib/equipo/validation";
import { defaultDisplayName } from "@/lib/profile";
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

  // N5: quien llega por una invitación no recibe espacio propio; la aceptación
  // crea su membresía en el espacio que lo invitó.
  if (!isInvitationPath(next)) {
    const ws = await ensureWorkspace(supabase, data.user);
    if (!ws.ok) return toLogin(request, ws.error);
  }

  // Perfil inicial (U1) si aún no existe. Sin sobrescribir uno ya editado.
  // Un fallo aquí no bloquea el login: Ajustes lo crea al guardar.
  await supabase
    .from("profile")
    .upsert(
      { user_id: data.user.id, display_name: defaultDisplayName(data.user) },
      { onConflict: "user_id", ignoreDuplicates: true },
    );

  return NextResponse.redirect(new URL(next, request.url));
}
