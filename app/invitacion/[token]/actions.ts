"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { acceptErrorCode, isInviteToken } from "@/lib/equipo/validation";
import { createClient } from "@/lib/supabase/server";

// Acepta la invitación con accept_invitation (N5). El token no se registra en
// ningún log; solo viaja en el formulario y en la ruta de la propia invitación.
export async function acceptInvitation(formData: FormData) {
  const token = formData.get("token");
  if (!isInviteToken(token)) redirect("/invitacion/invalida?error=invitation_invalid");

  const page = `/invitacion/${token}`;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(page)}`);

  const { error } = await supabase.rpc("accept_invitation", { p_token: token });
  if (error) redirect(`${page}?error=${acceptErrorCode(error.message)}`);

  revalidatePath("/espacio", "layout");
  redirect("/espacio");
}
