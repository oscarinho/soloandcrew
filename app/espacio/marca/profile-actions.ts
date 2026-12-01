"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { CONTENT_BRAND_SLUG } from "@/lib/content/validation";
import { parseUuid } from "@/lib/profile";
import { createClient } from "@/lib/supabase/server";

const PATH = "/espacio/marca";
const domain = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*$/;
const profileSchema = z.object({
  name: z.string().min(1, "El nombre es obligatorio.")
    .refine((name) => Array.from(name).length <= 80, "El nombre admite hasta 80 caracteres."),
  slug: z.string().regex(CONTENT_BRAND_SLUG, "Usa de 1 a 40 minúsculas, números o guiones en el slug."),
  kind: z.enum(["company_of_one", "marca_personal", "otra"], { error: "Tipo de marca no válido." }),
  domain: z.string().max(253).regex(domain, "Escribe el dominio en minúsculas y sin esquema.").nullable(),
  workspace_email: z.email("Correo de Google Workspace no válido.").nullable(),
  contact_email: z.email("Correo de contacto no válido.").nullable(),
  voice: z.string().nullable(),
  voice_examples: z.array(z.string()),
  avoid: z.array(z.string()),
  is_default: z.boolean(),
});

function profileBack(params: Record<string, string>): never {
  redirect(`${PATH}?${new URLSearchParams(params)}#perfiles`);
}

export async function saveBrandProfile(form: FormData) {
  const rawId = form.get("id");
  const id = parseUuid(rawId);
  if (rawId !== null && !id) profileBack({ perfilError: "Perfil no válido." });
  const target = { perfil: id ?? "nuevo" };
  const value = (key: string) => {
    const field = form.get(key);
    return typeof field === "string" ? field.trim() : "";
  };
  const lines = (key: string) => value(key).split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const parsed = profileSchema.safeParse({
    name: value("name"),
    slug: value("slug"),
    kind: value("kind"),
    domain: value("domain") || null,
    workspace_email: value("workspace_email") || null,
    contact_email: value("contact_email") || null,
    voice: value("voice") || null,
    voice_examples: lines("voice_examples"),
    avoid: lines("avoid"),
    is_default: form.get("is_default") === "on",
  });
  if (!parsed.success) profileBack({ ...target, perfilError: parsed.error.issues[0].message });

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(PATH)}`);
  const { data: workspaces } = await supabase.from("workspace").select("id").order("created_at").limit(1);
  const workspaceId = workspaces?.[0]?.id;
  if (!workspaceId) redirect("/espacio");
  const query = supabase.from("brand_profile");
  const { data, error } = id
    ? await query.update(parsed.data).eq("id", id).eq("workspace_id", workspaceId).select("id").maybeSingle()
    : await query.insert({ workspace_id: workspaceId, ...parsed.data }).select("id").single();
  if (error?.code === "23505") {
    profileBack({ ...target, perfilError: "El slug ya existe o el espacio ya tiene un perfil predeterminado." });
  }
  if (error || !data) profileBack({ ...target, perfilError: "No se pudo guardar el perfil de marca." });
  revalidatePath(PATH);
  revalidatePath("/espacio/contenido");
  profileBack({ perfil: data.id, perfilOk: "1" });
}
