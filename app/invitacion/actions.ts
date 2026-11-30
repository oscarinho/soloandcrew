"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { siteOrigin } from "@/lib/equipo/site-url";
import { acceptErrorCode, isInviteToken } from "@/lib/equipo/validation";
import { createClient } from "@/lib/supabase/server";
import { INVITE_COOKIE } from "./session";

export async function startInvitationLogin(token: string): Promise<never> {
  if (!isInviteToken(token)) redirect("/invitacion?error=invitation_invalid");

  const origin = siteOrigin(process.env.SITE_URL);
  const jar = await cookies();
  jar.set(INVITE_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 10 * 60,
    secure: !origin?.startsWith("http://"),
  });
  redirect("/login?next=/invitacion");
}

export async function acceptInvitation(linkToken: string | null) {
  const jar = await cookies();
  const fromLink = typeof linkToken === "string";
  const token = fromLink ? linkToken : jar.get(INVITE_COOKIE)?.value;
  if (!isInviteToken(token)) redirect("/invitacion?error=invitation_invalid");

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return startInvitationLogin(token);

  const { error } = await supabase.rpc("accept_invitation", { p_token: token });
  if (error) {
    const page = fromLink ? `/invitacion/${token}` : "/invitacion";
    redirect(`${page}?error=${acceptErrorCode(error.message)}`);
  }

  jar.delete({ name: INVITE_COOKIE, path: "/" });
  revalidatePath("/espacio", "layout");
  redirect("/espacio");
}
