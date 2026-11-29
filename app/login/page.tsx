import { Suspense } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { signInWithGoogle } from "./actions";

type SearchParams = Promise<{ next?: string; error?: string }>;

export default function LoginPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <main className="page-content grid min-h-screen place-items-center px-4 py-10">
      <Card className="w-full max-w-md space-y-5 p-6 sm:p-8">
        <h1>Entrar a Solo &amp; Crew</h1>
        <Suspense fallback={<p>Cargando…</p>}>
          <LoginForm searchParams={searchParams} />
        </Suspense>
      </Card>
    </main>
  );
}

async function LoginForm({ searchParams }: { searchParams: SearchParams }) {
  const { next, error } = await searchParams;
  return (
    <>
      {error ? (
        <p role="alert" className="notice-error">
          {error}
        </p>
      ) : null}
      <form action={signInWithGoogle}>
        <input type="hidden" name="next" value={next ?? ""} />
        <Button type="submit" className="w-full" size="lg">
          Entrar con Google
        </Button>
      </form>
    </>
  );
}
