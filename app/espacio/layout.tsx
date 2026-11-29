import { Suspense } from "react";
import { redirect } from "next/navigation";
import { defaultDisplayName } from "@/lib/profile";
import { createClient } from "@/lib/supabase/server";
import { AppShell } from "@/components/shell/app-shell";

export default function EspacioLayout({ children }: LayoutProps<"/espacio">) {
  return (
    <Suspense fallback={<p className="p-8 text-muted-foreground">Cargando…</p>}>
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
    <AppShell workspaceName={workspace?.name ?? "Solo & Crew"} displayName={displayName}>
      {workspace ? children : <p>Aún no tienes un espacio. Vuelve a entrar para crearlo.</p>}
    </AppShell>
  );
}
