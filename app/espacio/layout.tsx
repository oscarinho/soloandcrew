import { Suspense } from "react";
import { redirect } from "next/navigation";
import { defaultDisplayName } from "@/lib/profile";
import { createClient } from "@/lib/supabase/server";
import { EspacioNav } from "./nav";

const header = {
  display: "flex",
  justifyContent: "space-between",
  alignItems: "center",
  padding: "1rem 2rem",
  borderBottom: "1px solid #ddd",
  fontFamily: "system-ui, sans-serif",
};

// Layout autenticado mínimo: cabecera, salida y contenedor.
export default function EspacioLayout({ children }: LayoutProps<"/espacio">) {
  return (
    <Suspense fallback={<p style={{ padding: "2rem" }}>Cargando…</p>}>
      <Shell>{children}</Shell>
    </Suspense>
  );
}

async function Shell({ children }: { children: React.ReactNode }) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login?next=/espacio");

  // RLS: solo workspaces con membresía activa del usuario.
  const [{ data: workspaces }, { data: profile }] = await Promise.all([
    supabase.from("workspace").select("id, name").order("created_at").limit(1),
    supabase.from("profile").select("display_name").eq("user_id", user.id).maybeSingle(),
  ]);
  const workspace = workspaces?.[0];
  const displayName = profile?.display_name ?? defaultDisplayName(user);

  return (
    <>
      <header style={header}>
        <strong>{workspace?.name ?? "Solo & Crew"}</strong>
        <span style={{ display: "flex", gap: "1rem", alignItems: "center" }}>
          <span>{displayName}</span>
          <form action="/auth/signout" method="post">
            <button type="submit">Salir</button>
          </form>
        </span>
      </header>
      <EspacioNav />
      <main style={{ fontFamily: "system-ui, sans-serif", padding: "2rem" }}>
        {workspace ? children : <p>Aún no tienes un espacio. Vuelve a entrar para crearlo.</p>}
      </main>
    </>
  );
}
