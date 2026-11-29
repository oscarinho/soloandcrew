import { Suspense } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";

export default function Home() {
  return (
    <main className="page-content mx-auto grid min-h-screen w-full max-w-xl content-center gap-5 px-5 py-12">
      <h1>Solo &amp; Crew</h1>
      <p className="max-w-prose text-base leading-relaxed text-muted-foreground">
        Tu empresa en un solo lugar: empiezas tú y sumas empleados, freelancers o proveedores cuando
        haga falta, con cada quien viendo solo lo suyo.
      </p>
      <p>
        <Suspense
          fallback={
            <Link href="/login" className="button-link">
              Entrar
            </Link>
          }
        >
          <EntryButton />
        </Suspense>
      </p>
    </main>
  );
}

async function EntryButton() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  return user ? (
    <Link href="/espacio" className="button-link">
      Ir a mi espacio
    </Link>
  ) : (
    <Link href="/login" className="button-link">
      Entrar
    </Link>
  );
}
