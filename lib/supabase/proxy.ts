import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { loginPathWithNext, requiresSession } from "@/lib/auth/login-redirect";
import { getSupabaseEnv } from "./env";

// Refresca la sesión de Supabase en cada petición y propaga las cookies.
// No decide permisos: eso lo hacen RLS y las páginas.
export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({ request });
  const { url, anonKey } = getSupabaseEnv();

  const supabase = createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) =>
          response.cookies.set(name, value, options),
        );
      },
    },
  });

  const {
    data: { user },
  } = await supabase.auth.getUser();

  // F1: sin sesión, /espacio/<sección>?<query> va a /login?next=<sección+query>.
  // Solo GET/HEAD (navegación); Server Actions y demás siguen su camino y el
  // layout de /espacio mantiene su redirect como respaldo.
  const { pathname, search } = request.nextUrl;
  const isNavigation = request.method === "GET" || request.method === "HEAD";
  if (!user && isNavigation && requiresSession(pathname)) {
    const redirect = NextResponse.redirect(new URL(loginPathWithNext(pathname + search), request.url));
    response.cookies.getAll().forEach((cookie) => redirect.cookies.set(cookie));
    return redirect;
  }
  return response;
}
