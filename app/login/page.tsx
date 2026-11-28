import { Suspense } from "react";
import { signInWithGoogle } from "./actions";

type SearchParams = Promise<{ next?: string; error?: string }>;

const main = { fontFamily: "system-ui, sans-serif", padding: "3rem", maxWidth: 480 };

export default function LoginPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <main style={main}>
      <h1>Entrar a Solo &amp; Crew</h1>
      <Suspense fallback={<p>Cargando…</p>}>
        <LoginForm searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function LoginForm({ searchParams }: { searchParams: SearchParams }) {
  const { next, error } = await searchParams;
  return (
    <>
      {error ? (
        <p role="alert" style={{ color: "#b00020" }}>
          {error}
        </p>
      ) : null}
      <form action={signInWithGoogle}>
        <input type="hidden" name="next" value={next ?? ""} />
        <button type="submit" style={{ padding: "0.5rem 1rem", fontSize: "1rem" }}>
          Entrar con Google
        </button>
      </form>
    </>
  );
}
