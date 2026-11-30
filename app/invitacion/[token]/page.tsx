import type { Metadata } from "next";
import { Suspense } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { acceptErrorMessage, isInviteToken } from "@/lib/equipo/validation";
import { createClient } from "@/lib/supabase/server";
import { acceptInvitation } from "./actions";

// El token va en la ruta: que no salga en el Referer hacia otros sitios.
export const metadata: Metadata = { title: "Invitación", referrer: "no-referrer" };

type Params = Promise<{ token: string }>;
type SearchParams = Promise<{ error?: string }>;

export default function InvitacionPage({ params, searchParams }: { params: Params; searchParams: SearchParams }) {
  return (
    <main className="page-content grid min-h-screen place-items-center px-4 py-10">
      <Card className="w-full max-w-md space-y-5 p-6 sm:p-8">
        <h1>Invitación a Solo &amp; Crew</h1>
        <Suspense fallback={<p>Cargando…</p>}>
          <Invitacion params={params} searchParams={searchParams} />
        </Suspense>
      </Card>
    </main>
  );
}

async function Invitacion({ params, searchParams }: { params: Params; searchParams: SearchParams }) {
  const [{ token }, { error }] = await Promise.all([params, searchParams]);

  if (!isInviteToken(token)) {
    return (
      <p role="alert" className="notice-error">
        {acceptErrorMessage("invitation_invalid")}
      </p>
    );
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  return (
    <>
      {error ? (
        <p role="alert" className="notice-error">
          {acceptErrorMessage(error)}
        </p>
      ) : null}
      {!user ? (
        <>
          <p>Te invitaron a un espacio de trabajo. Entra con la cuenta de Google del correo invitado.</p>
          {/* GET a /login?next=/invitacion/<token>: tras el login vuelves aquí. */}
          <form action="/login" method="get">
            <input type="hidden" name="next" value={`/invitacion/${token}`} />
            <Button type="submit" className="w-full" size="lg">
              Entrar con Google para aceptar
            </Button>
          </form>
        </>
      ) : (
        <>
          <p>
            Entraste como <strong>{user.email ?? "sin correo"}</strong>.
          </p>
          <form action={acceptInvitation}>
            <input type="hidden" name="token" value={token} />
            <Button type="submit" className="w-full" size="lg">
              Aceptar invitación
            </Button>
          </form>
        </>
      )}
    </>
  );
}
