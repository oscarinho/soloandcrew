import { LogOut } from "lucide-react";
import type { ReactNode } from "react";
import { EspacioNav } from "@/app/espacio/nav";
import { Button } from "@/components/ui/button";
import { Brand } from "./brand";
import { MobileNav } from "./mobile-nav";

export function AppShell({ workspaceName, displayName, children }: {
  workspaceName: string;
  displayName: string;
  children: ReactNode;
}) {
  const initial = Array.from(displayName.trim())[0]?.toLocaleUpperCase("es");

  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[14rem_minmax(0,1fr)] lg:bg-sidebar">
      <a href="#contenido-principal" className="sr-only z-50 rounded-control bg-card p-3 focus:not-sr-only focus:fixed focus:top-2 focus:left-2">
        Ir al contenido
      </a>
      <aside className="sticky top-0 hidden h-dvh self-start overflow-y-auto border-r border-sidebar-border bg-sidebar px-3 py-6 text-sidebar-foreground lg:block">
        <div className="mb-8 px-2"><Brand /></div>
        <EspacioNav />
      </aside>
      <div className="min-w-0 bg-background">
        <header className="sticky top-0 z-20 border-b border-border bg-card/95">
          <div className="mx-auto flex min-h-16 max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-2 sm:px-7 lg:px-9">
            <div className="flex min-w-0 flex-1 items-center gap-3">
              <MobileNav />
              <span className="min-w-0 truncate text-sm font-semibold">{workspaceName}</span>
            </div>
            <div className="flex min-w-0 items-center gap-2 sm:gap-3">
              <span aria-hidden="true" className="grid size-8 shrink-0 place-items-center rounded-full bg-primary/10 text-sm font-bold text-primary">
                {initial}
              </span>
              <span className="max-w-[30vw] truncate text-xs text-muted-foreground sm:max-w-56 sm:text-sm">{displayName}</span>
              <form action="/auth/signout" method="post">
                <Button type="submit" variant="quiet" size="sm">
                  <LogOut size={15} aria-hidden="true" /> Salir
                </Button>
              </form>
            </div>
          </div>
        </header>
        <main id="contenido-principal" tabIndex={-1} className="page-content mx-auto w-full max-w-6xl min-w-0 px-4 pt-7 pb-12 sm:px-7 sm:pt-9 lg:px-9">
          {children}
        </main>
      </div>
    </div>
  );
}
