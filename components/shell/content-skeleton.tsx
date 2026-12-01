// Esqueleto del contenido mientras carga una página: título y dos bloques grises.
export function ContentSkeleton() {
  return (
    <div role="status" aria-live="polite" className="grid gap-5">
      <span className="sr-only">Cargando…</span>
      <div aria-hidden="true" className="grid gap-5 motion-safe:animate-pulse">
        <div className="h-10 w-48 rounded-control bg-muted" />
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="h-32 rounded-card border border-border bg-card" />
          <div className="h-32 rounded-card border border-border bg-card" />
        </div>
      </div>
    </div>
  );
}
