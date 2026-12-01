import { Suspense } from "react";
import { redirect } from "next/navigation";
import { defaultDisplayName } from "@/lib/profile";
import { createClient } from "@/lib/supabase/server";
import { AppShell, AppShellSkeleton } from "@/components/shell/app-shell";
import { pendingCount } from "@/lib/nav";

export default function EspacioLayout({ children }: LayoutProps<"/espacio">) {
  return (
    <Suspense fallback={<AppShellSkeleton />}>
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
  const [{ data: workspaces }, { data: profile }, pending] = await Promise.all([
    supabase.from("workspace").select("id, name").order("created_at").limit(1),
    supabase.from("profile").select("display_name").eq("user_id", user.id).maybeSingle(),
    // La RLS ya filtra las propuestas visibles; si falla, sin contador.
    supabase.from("change_proposal").select("id", { count: "exact", head: true }).eq("status", "pending"),
  ]);
  const workspace = workspaces?.[0];
  const displayName = profile?.display_name ?? defaultDisplayName(user);

  return (
    <AppShell
      workspaceName={workspace?.name ?? "Solo & Crew"}
      displayName={displayName}
      pendingApprovals={pending.error ? 0 : pendingCount(pending.count)}
    >
      {workspace ? children : <p>Aún no tienes un espacio. Vuelve a entrar para crearlo.</p>}
    </AppShell>
  );
}
