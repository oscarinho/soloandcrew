import { Suspense } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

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
  const { data: workspaces } = await supabase.from("workspace").select("id, name").limit(1);
  const workspace = workspaces?.[0];

  return (
    <>
      <header style={header}>
        <strong>{workspace?.name ?? "Solo & Crew"}</strong>
        <span style={{ display: "flex", gap: "1rem", alignItems: "center" }}>
          <span>{user.email}</span>
          <form action="/auth/signout" method="post">
            <button type="submit">Salir</button>
          </form>
        </span>
      </header>
      <main style={{ fontFamily: "system-ui, sans-serif", padding: "2rem" }}>
        {workspace ? children : <p>Aún no tienes un espacio. Vuelve a entrar para crearlo.</p>}
      </main>
    </>
  );
}
