import { Suspense, type ReactNode } from "react";
import { AppShell } from "@/components/shell/app-shell";
import { defaultDisplayName } from "@/lib/profile";
import { createClient } from "@/lib/supabase/server";

export default function ApprovalsLayout({ children }: { children: ReactNode }) {
  return <Suspense fallback={<p className="p-8 text-muted-foreground">Cargando…</p>}><ApprovalsShell>{children}</ApprovalsShell></Suspense>;
}

async function ApprovalsShell({ children }: { children: ReactNode }) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return <main className="page-content mx-auto w-full max-w-3xl px-4 py-10 sm:px-8">{children}</main>;

  const [{ data: workspaces }, { data: profile }] = await Promise.all([
    supabase.from("workspace").select("id, name").order("created_at").limit(1),
    supabase.from("profile").select("display_name").eq("user_id", user.id).maybeSingle(),
  ]);

  return (
    <AppShell workspaceName={workspaces?.[0]?.name ?? "Solo & Crew"} displayName={profile?.display_name ?? defaultDisplayName(user)}>
      {children}
    </AppShell>
  );
}
