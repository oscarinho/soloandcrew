"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { parseUuid, validateDisplayName, validateTimezone, validateWorkspaceName } from "@/lib/profile";
import { createClient } from "@/lib/supabase/server";

function back(params: Record<string, string>): never {
  redirect(`/espacio/ajustes?${new URLSearchParams(params).toString()}`);
}

// Guarda el perfil propio. Upsert: si no existe, lo crea. La RLS solo permite
// la fila propia (user_id = auth.uid()) y nunca a un agente.
export async function saveProfile(formData: FormData) {
  const name = validateDisplayName(formData.get("display_name"));
  if (!name.ok) back({ error: name.error });
  const tz = validateTimezone(formData.get("timezone"));
  if (!tz.ok) back({ error: tz.error });
  const rawLimit = formData.get("wip_limit");
  const wipLimit = typeof rawLimit === "string" && /^\d{1,2}$/.test(rawLimit) ? Number(rawLimit) : NaN;
  if (!Number.isInteger(wipLimit) || wipLimit < 1 || wipLimit > 20) {
    back({ error: "El límite de tareas en curso debe ser un entero entre 1 y 20." });
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login?next=/espacio/ajustes");

  const { error } = await supabase
    .from("profile")
    .upsert(
      { user_id: user.id, display_name: name.value, timezone: tz.value, wip_limit: wipLimit },
      { onConflict: "user_id" },
    );
  if (error) back({ error: "No se pudo guardar tu perfil." });

  revalidatePath("/espacio", "layout");
  back({ ok: "perfil" });
}

// Renombra el workspace. Solo el owner: lo exige la política workspace_update;
// si la RLS no deja actualizar, no vuelve ninguna fila y avisamos.
export async function saveWorkspaceName(formData: FormData) {
  const workspaceId = parseUuid(formData.get("workspace_id"));
  if (!workspaceId) back({ error: "Solicitud inválida." });
  const name = validateWorkspaceName(formData.get("workspace_name"));
  if (!name.ok) back({ error: name.error });

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("workspace")
    .update({ name: name.value })
    .eq("id", workspaceId)
    .select("id");
  if (error || !data || data.length === 0) {
    back({ error: "Solo el dueño puede cambiar el nombre del espacio." });
  }

  revalidatePath("/espacio", "layout");
  back({ ok: "espacio" });
}
