"use client";

import { Ellipsis, FileText } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { cn } from "@/lib/cn";
import { activeSectionHref, NAV_SECTIONS } from "@/lib/nav";
import { EspacioNav, navIcons } from "./nav";

const tabs = NAV_SECTIONS.filter(({ ready, mobileTab }) => ready && mobileTab);

export function EspacioTabs({ pendingApprovals = 0 }: { pendingApprovals?: number }) {
  return <TabBar active={activeSectionHref(usePathname())} pendingApprovals={pendingApprovals} />;
}

export function EspacioTabsStatic() {
  return <TabBar active={null} pendingApprovals={0} />;
}

function tabStyle(active: boolean) {
  return cn(
    "flex min-h-11 min-w-0 flex-col items-center justify-center gap-0.5 rounded-control px-0.5 text-[0.6875rem] font-medium",
    active ? "bg-sidebar-accent font-semibold text-sidebar-primary" : "text-sidebar-foreground hover:bg-sidebar-hover",
  );
}

function TabBar({ active, pendingApprovals }: { active: string | null; pendingApprovals: number }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const desktop = window.matchMedia("(min-width: 48rem)");
    const closeOnDesktop = (event: MediaQueryListEvent) => {
      if (event.matches) setOpen(false);
    };
    desktop.addEventListener("change", closeOnDesktop);
    return () => desktop.removeEventListener("change", closeOnDesktop);
  }, [open]);

  const moreActive = active !== null && !tabs.some(({ href }) => href === active);
  return (
    <nav
      aria-label="Navegación rápida"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-sidebar-border bg-sidebar px-2 pb-[env(safe-area-inset-bottom)] text-sidebar-foreground md:hidden"
    >
      <ul className="grid grid-cols-5 gap-1 py-1.5">
        {tabs.map(({ href, label }) => {
          const Icon = navIcons[href as keyof typeof navIcons] ?? FileText;
          return (
            <li key={href} className="min-w-0">
              <Link href={href} className={tabStyle(active === href)} aria-current={active === href ? "page" : undefined}>
                <Icon size={19} strokeWidth={1.7} aria-hidden="true" />
                {label === "Contenido" ? "Crear" : label}
              </Link>
            </li>
          );
        })}
        <li className="min-w-0">
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>
              <button type="button" className={cn("w-full", tabStyle(moreActive))}>
                <Ellipsis size={19} strokeWidth={1.7} aria-hidden="true" />
                Más
              </button>
            </DialogTrigger>
            <DialogContent
              title="Más"
              description="Navegación completa del espacio"
              className="top-auto right-0 bottom-0 left-0 max-h-[85dvh] w-full max-w-none translate-x-0 translate-y-0 rounded-t-panel rounded-b-none border-sidebar-border bg-sidebar pb-[calc(1rem+env(safe-area-inset-bottom))] text-sidebar-foreground md:hidden [&>div:first-child>button]:min-h-11 [&>div:first-child>button]:min-w-11"
            >
              <div className="mt-4">
                <EspacioNav onNavigate={() => setOpen(false)} pendingApprovals={pendingApprovals} />
              </div>
            </DialogContent>
          </Dialog>
        </li>
      </ul>
    </nav>
  );
}
