"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { safeNextPath } from "@/lib/auth/redirect";
import { createClient } from "@/lib/supabase/server";

// Inicia el flujo OAuth (PKCE) con Google. El verificador PKCE queda en cookie
// y /auth/callback lo canjea por la sesión.
export async function signInWithGoogle(formData: FormData) {
  const next = safeNextPath(formData.get("next")?.toString());
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  if (!host) redirect(`/login?error=${encodeURIComponent("No se pudo iniciar sesión.")}`);
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  const origin = `${proto}://${host}`;

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: `${origin}/auth/callback?next=${encodeURIComponent(next)}` },
  });

  if (error || !data.url) {
    redirect(`/login?error=${encodeURIComponent("No se pudo iniciar sesión con Google.")}`);
  }
  redirect(data.url);
}
