import { Suspense, type ReactNode } from "react";
import { EspacioNav, EspacioNavStatic } from "@/app/espacio/nav";
import { EspacioTabs, EspacioTabsStatic } from "@/app/espacio/tabs";
import { Brand } from "./brand";
import { ContentSkeleton } from "./content-skeleton";
import { UserMenu } from "./user-menu";

// Fallback del layout mientras se resuelven sesión y espacio: misma estructura
// (marca, navegación y cabecera) con marcadores grises, nunca una pantalla en blanco.
export function AppShellSkeleton() {
  return (
    <Frame
      nav={<Suspense fallback={<EspacioNavStatic />}><EspacioNav /></Suspense>}
      tabs={<Suspense fallback={<EspacioTabsStatic />}><EspacioTabs /></Suspense>}
      header={
        <>
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <span aria-hidden="true" className="h-4 w-32 rounded-control bg-muted" />
          </div>
          <span aria-hidden="true" className="size-8 rounded-full bg-muted" />
        </>
      }
    >
      <ContentSkeleton />
    </Frame>
  );
}

export function AppShell({ workspaceName, displayName, pendingApprovals = 0, children }: {
  workspaceName: string;
  displayName: string;
  pendingApprovals?: number;
  children: ReactNode;
}) {
  const initial = Array.from(displayName.trim())[0]?.toLocaleUpperCase("es");

  return (
    <Frame
      nav={<EspacioNav pendingApprovals={pendingApprovals} />}
      tabs={<EspacioTabs pendingApprovals={pendingApprovals} />}
      header={
        <>
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <span className="min-w-0 truncate text-sm font-semibold">{workspaceName}</span>
          </div>
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            <span className="max-w-[30vw] truncate text-xs text-muted-foreground sm:max-w-56 sm:text-sm">{displayName}</span>
            <UserMenu displayName={displayName} initial={initial} />
          </div>
        </>
      }
    >
      {children}
    </Frame>
  );
}

function Frame({ nav, tabs, header, children }: { nav: ReactNode; tabs: ReactNode; header: ReactNode; children: ReactNode }) {
  return (
    <div className="min-h-screen md:grid md:grid-cols-[14rem_minmax(0,1fr)] md:bg-sidebar">
      <a href="#contenido-principal" className="sr-only z-50 rounded-control bg-card p-3 focus:not-sr-only focus:fixed focus:top-2 focus:left-2">
        Ir al contenido
      </a>
      <aside className="sticky top-0 hidden h-dvh self-start overflow-y-auto border-r border-sidebar-border bg-sidebar px-3 py-6 text-sidebar-foreground md:block">
        <div className="mb-8 px-2"><Brand /></div>
        {nav}
      </aside>
      <div className="min-w-0 bg-background">
        <header className="sticky top-0 z-20 border-b border-border bg-card/95">
          <div className="mx-auto flex min-h-16 max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-2 sm:px-7 lg:px-9">
            {header}
          </div>
        </header>
        <main id="contenido-principal" tabIndex={-1} className="page-content mx-auto w-full max-w-6xl min-w-0 px-4 pt-7 pb-[calc(5rem+env(safe-area-inset-bottom))] sm:px-7 sm:pt-9 md:pb-12 lg:px-9">
          {children}
        </main>
      </div>
      {tabs}
    </div>
  );
}
