import { Suspense, type ReactNode } from "react";
import { AppShell, AppShellSkeleton } from "@/components/shell/app-shell";
import { pendingCount } from "@/lib/nav";
import { defaultDisplayName } from "@/lib/profile";
import { createClient } from "@/lib/supabase/server";

export default function ApprovalsLayout({ children }: { children: ReactNode }) {
  return <Suspense fallback={<AppShellSkeleton />}><ApprovalsShell>{children}</ApprovalsShell></Suspense>;
}

async function ApprovalsShell({ children }: { children: ReactNode }) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return <main className="page-content mx-auto w-full max-w-3xl px-4 py-10 sm:px-8">{children}</main>;

  const [{ data: workspaces }, { data: profile }, pending] = await Promise.all([
    supabase.from("workspace").select("id, name").order("created_at").limit(1),
    supabase.from("profile").select("display_name").eq("user_id", user.id).maybeSingle(),
    // La RLS ya filtra las propuestas visibles; si falla, sin contador.
    supabase.from("change_proposal").select("id", { count: "exact", head: true }).eq("status", "pending"),
  ]);

  return (
    <AppShell
      workspaceName={workspaces?.[0]?.name ?? "Solo & Crew"}
      displayName={profile?.display_name ?? defaultDisplayName(user)}
      pendingApprovals={pending.error ? 0 : pendingCount(pending.count)}
    >
      {children}
    </AppShell>
  );
}
