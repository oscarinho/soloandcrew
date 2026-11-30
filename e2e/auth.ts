// Sesión de prueba sin Google: pone contraseña a un usuario del seed (stack local)
// y obtiene las cookies de @supabase/ssr con el mismo formato que usa la app.
import { createClient } from "@supabase/supabase-js";
import { createServerClient } from "@supabase/ssr";
import type { BrowserContext } from "@playwright/test";

export const SB_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "http://127.0.0.1:54321";
const ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";
const SERVICE = process.env.SUPABASE_TEST_SERVICE_ROLE_KEY ?? "";
export const BASE_URL = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3100";

export const USERS = {
  owner: { id: "00000000-0000-0000-0000-0000000000a1", email: "owner@example.test" },
  employee: { id: "00000000-0000-0000-0000-0000000000a2", email: "employee@example.test" },
  contractor: { id: "00000000-0000-0000-0000-0000000000a3", email: "contractor@example.test" },
  viewer: { id: "00000000-0000-0000-0000-0000000000a4", email: "viewer@example.test" },
} as const;
export type Role = keyof typeof USERS;

// Contraseña solo para el stack local efímero; no es un secreto.
const PASSWORD = "e2e-local-only-Passw0rd!";

// Seguridad: estas pruebas cambian contraseñas y escriben datos. Solo contra el stack local.
function assertLocal() {
  const host = new URL(SB_URL).hostname;
  if (!["127.0.0.1", "localhost"].includes(host)) {
    throw new Error(`E2E solo corre contra Supabase local; NEXT_PUBLIC_SUPABASE_URL apunta a ${host}.`);
  }
}

export function admin() {
  assertLocal();
  if (!SERVICE) throw new Error("Falta SUPABASE_TEST_SERVICE_ROLE_KEY (supabase status -o env).");
  return createClient(SB_URL, SERVICE, { auth: { persistSession: false } });
}

export async function sessionCookies(role: Role) {
  const u = USERS[role];
  const { error: e1 } = await admin().auth.admin.updateUserById(u.id, { password: PASSWORD });
  if (e1) throw e1;
  const jar = new Map<string, string>();
  const sb = createServerClient(SB_URL, ANON, {
    cookies: {
      getAll: () => [...jar].map(([name, value]) => ({ name, value })),
      setAll: (list) => list.forEach(({ name, value }) => (value ? jar.set(name, value) : jar.delete(name))),
    },
  });
  const { error } = await sb.auth.signInWithPassword({ email: u.email, password: PASSWORD });
  if (error) throw error;
  const host = new URL(BASE_URL).hostname;
  return [...jar].map(([name, value]) => ({ name, value, domain: host, path: "/", httpOnly: false, secure: false, sameSite: "Lax" as const }));
}

export async function loginAs(context: BrowserContext, role: Role) {
  await context.addCookies(await sessionCookies(role));
}
