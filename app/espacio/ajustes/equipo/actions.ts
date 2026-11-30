"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { inviteLink, isInvitableRole, parseGrantInput, parseInviteInput } from "@/lib/equipo/validation";
import { parseUuid } from "@/lib/profile";
import { createClient } from "@/lib/supabase/server";

const PATH = "/espacio/ajustes/equipo";

function fail(message: string): never {
  redirect(`${PATH}?error=${encodeURIComponent(message)}`);
}

function done(ok: string): never {
  revalidatePath(PATH);
  redirect(`${PATH}?ok=${ok}`);
}

async function sessionClient() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect(`/login?next=${PATH}`);
  return { supabase, user };
}

async function requestOrigin(): Promise<string | null> {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  if (!host) return null;
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}

export type InviteState = { link?: string; email?: string; error?: string };

// Crea la invitación (create_invitation). El enlace vuelve solo en el estado de
// esta acción: no va a la URL, a logs ni se guarda (la base solo tiene el hash).
export async function createInvite(_prev: InviteState, formData: FormData): Promise<InviteState> {
  const workspaceId = parseUuid(formData.get("workspace_id"));
  if (!workspaceId) return { error: "Solicitud inválida." };
  const input = parseInviteInput(formData.get("email"), formData.get("role"));
  if (!input.ok) return { error: input.error };

  const { supabase } = await sessionClient();
  const origin = await requestOrigin();
  if (!origin) return { error: "No se pudo crear la invitación." };

  const { data, error } = await supabase.rpc("create_invitation", {
    p_workspace: workspaceId,
    p_email: input.value.email,
    p_role: input.value.role,
  });
  if (error || typeof data !== "string") return { error: "No se pudo crear la invitación." };

  revalidatePath(PATH);
  return { link: inviteLink(origin, data), email: input.value.email };
}

export async function revokeInvite(formData: FormData) {
  const id = parseUuid(formData.get("invitation_id"));
  if (!id) fail("Solicitud inválida.");
  const { supabase } = await sessionClient();
  const { error } = await supabase.rpc("revoke_invitation", { p_invitation: id });
  if (error) fail("No se pudo anular la invitación.");
  done("anulada");
}

function memberError(message: string | undefined, fallback: string): string {
  return message === "last_owner" ? "El espacio necesita al menos un dueño activo." : fallback;
}

export async function changeRole(formData: FormData) {
  const id = parseUuid(formData.get("membership_id"));
  const role = formData.get("role");
  if (!id || !isInvitableRole(role)) fail("Solicitud inválida.");
  const { supabase } = await sessionClient();
  const { error } = await supabase.rpc("set_member_role", { p_membership: id, p_role: role });
  if (error) fail(memberError(error.message, "No se pudo cambiar el rol."));
  done("rol");
}

export async function removeMember(formData: FormData) {
  const id = parseUuid(formData.get("membership_id"));
  if (!id) fail("Solicitud inválida.");
  const { supabase } = await sessionClient();
  const { error } = await supabase.rpc("revoke_member", { p_membership: id });
  if (error) fail(memberError(error.message, "No se pudo quitar el acceso."));
  done("quitado");
}

// Asigna un cliente o proyecto (access_grant). Las políticas de owner ya
// existen; además se comprueba que el recurso sea de este espacio.
export async function addGrant(formData: FormData) {
  const workspaceId = parseUuid(formData.get("workspace_id"));
  const membershipId = parseUuid(formData.get("membership_id"));
  if (!workspaceId || !membershipId) fail("Solicitud inválida.");
  const input = parseGrantInput(formData.get("kind"), formData.get("resource"));
  if (!input.ok) fail(input.error);

  const { supabase, user } = await sessionClient();
  const { data: resource } = await supabase
    .from(input.value.table)
    .select("id")
    .eq("workspace_id", workspaceId)
    .eq("id", input.value.resourceId)
    .maybeSingle();
  if (!resource) fail("Ese recurso no está en tu espacio.");

  const { error } = await supabase.from("access_grant").insert({
    workspace_id: workspaceId,
    membership_id: membershipId,
    resource_type: input.value.resourceType,
    resource_id: input.value.resourceId,
    granted_by: user.id,
  });
  if (error) fail(error.code === "23505" ? "Ya tenía ese acceso." : "No se pudo asignar el acceso.");
  done("asignado");
}

export async function removeGrant(formData: FormData) {
  const id = parseUuid(formData.get("grant_id"));
  if (!id) fail("Solicitud inválida.");
  const { supabase } = await sessionClient();
  const { data, error } = await supabase.from("access_grant").delete().eq("id", id).select("id");
  if (error || !data || data.length === 0) fail("No se pudo quitar el acceso.");
  done("acceso-quitado");
}
