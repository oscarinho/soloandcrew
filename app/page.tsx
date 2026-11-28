import { Suspense } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";

const button = {
  display: "inline-block",
  padding: "0.6rem 1.2rem",
  border: "1px solid #333",
  borderRadius: 6,
  textDecoration: "none",
  color: "inherit",
};

export default function Home() {
  return (
    <main style={{ fontFamily: "system-ui, sans-serif", padding: "3rem", maxWidth: 640 }}>
      <h1>Solo &amp; Crew</h1>
      <p>
        Tu empresa en un solo lugar: empiezas tú y sumas empleados, freelancers o proveedores cuando
        haga falta, con cada quien viendo solo lo suyo.
      </p>
      <p>
        <Suspense
          fallback={
            <Link href="/login" style={button}>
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
    <Link href="/espacio" style={button}>
      Ir a mi espacio
    </Link>
  ) : (
    <Link href="/login" style={button}>
      Entrar
    </Link>
  );
}
