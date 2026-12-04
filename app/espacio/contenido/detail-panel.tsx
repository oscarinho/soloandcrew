"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { X } from "lucide-react";
import { useEffect, useRef, useSyncExternalStore, type ReactNode } from "react";

const desktop = "(min-width: 64rem)";

function subscribe(update: () => void) {
  const media = window.matchMedia(desktop);
  media.addEventListener("change", update);
  return () => media.removeEventListener("change", update);
}

const isCompact = () => !window.matchMedia(desktop).matches;
const serverViewport = () => false;

export function DetailPanel({ closeHref, children, heading, actions }: {
  closeHref: string;
  heading: ReactNode;
  children: ReactNode;
  actions: ReactNode;
}) {
  const compact = useSyncExternalStore(subscribe, isCompact, serverViewport);
  const panel = useRef<HTMLElement>(null);
  const router = useRouter();

  useEffect(() => {
    const element = panel.current;
    if (!compact || !element) return;
    const priorFocus = document.activeElement;
    const overflow = document.documentElement.style.overflow;
    document.documentElement.style.overflow = "hidden";

    // Deja disponibles los portales de los diálogos que se abran desde el panel.
    const background: HTMLElement[] = [];
    for (let node: HTMLElement = element; node.parentElement && node.parentElement !== document.body; node = node.parentElement) {
      for (const sibling of node.parentElement.children) {
        if (sibling instanceof HTMLElement && sibling !== node && !sibling.inert) {
          sibling.inert = true;
          background.push(sibling);
        }
      }
    }
    if (!element.contains(document.activeElement)) element.focus({ preventScroll: true });
    return () => {
      for (const sibling of background) sibling.inert = false;
      document.documentElement.style.overflow = overflow;
      if (priorFocus instanceof HTMLElement && priorFocus.isConnected && !element.contains(priorFocus)) {
        priorFocus.focus({ preventScroll: true });
      }
    };
  }, [compact]);

  return (
    <section
      ref={panel}
      tabIndex={-1}
      role={compact ? "dialog" : undefined}
      aria-modal={compact || undefined}
      aria-labelledby="titulo-pieza"
      onKeyDown={(event) => {
        if (compact && event.key === "Escape" && !event.defaultPrevented && event.currentTarget.contains(event.target as Node)) {
          router.push(closeHref);
        }
      }}
      className="fixed inset-0 z-[35] flex min-h-0 min-w-0 flex-col bg-card lg:static lg:z-auto lg:rounded-card lg:border lg:border-border"
    >
      <header className="flex shrink-0 items-start justify-between gap-3 border-b border-border px-4 pt-[calc(1rem+env(safe-area-inset-top))] pb-4 sm:px-5 lg:pt-5">
        <div className="min-w-0 flex-1">{heading}</div>
        <Link
          href={closeHref}
          className="inline-flex size-11 shrink-0 items-center justify-center rounded-control text-foreground no-underline hover:bg-muted"
          aria-label="Cerrar detalle"
        >
          <X size={20} aria-hidden="true" />
        </Link>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4 sm:px-5 lg:overflow-visible">
        {children}
      </div>
      {actions}
    </section>
  );
}
