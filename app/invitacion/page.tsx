import { cookies } from "next/headers";
import { Suspense } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { acceptErrorMessage, isInviteToken } from "@/lib/equipo/validation";
import { createClient } from "@/lib/supabase/server";
import { acceptInvitation } from "./actions";
import { INVITE_COOKIE } from "./session";

type SearchParams = Promise<{ error?: string }>;

export default function InvitacionPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <main className="page-content grid min-h-screen place-items-center px-4 py-10">
      <Card className="w-full max-w-md space-y-5 p-6 sm:p-8">
        <h1>Invitación a Solo &amp; Crew</h1>
        <Suspense fallback={<p>Cargando…</p>}>
          <InvitacionPendiente searchParams={searchParams} />
        </Suspense>
      </Card>
    </main>
  );
}

async function InvitacionPendiente({ searchParams }: { searchParams: SearchParams }) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const jar = await cookies();
  if (!user || !isInviteToken(jar.get(INVITE_COOKIE)?.value)) {
    return <p role="alert" className="notice-error">Abre otra vez el enlace de invitación.</p>;
  }

  const { error } = await searchParams;
  return (
    <>
      {error && <p role="alert" className="notice-error">{acceptErrorMessage(error)}</p>}
      <p>Entraste como <strong>{user.email ?? "sin correo"}</strong>.</p>
      <form action={acceptInvitation.bind(null, null)}>
        <Button type="submit" className="w-full" size="lg">
          Aceptar invitación
        </Button>
      </form>
    </>
  );
}
