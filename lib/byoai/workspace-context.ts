import type { createClient } from "@/lib/supabase/server";
import { buildContext } from "./context";

export async function workspacePromptContext(
  db: Awaited<ReturnType<typeof createClient>>,
  workspace: { id: string; name: string },
): Promise<string> {
  const { data } = await db.from("brand_kit_version").select("voice")
    .eq("workspace_id", workspace.id).eq("status", "aprobada")
    .order("version", { ascending: false }).limit(1).maybeSingle();
  return buildContext({ workspaceName: workspace.name, brandVoice: data?.voice });
}
