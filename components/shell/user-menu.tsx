"use client";

import Link from "next/link";
import { LogOut, Settings } from "lucide-react";
import { useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";

// Menú de la cuenta: la inicial abre un panel con los controles de la cuenta.
// <details> funciona sin JS; con JS se cierra con Escape y al hacer clic fuera.
export function UserMenu({ displayName, initial }: { displayName: string; initial?: string }) {
  const ref = useRef<HTMLDetailsElement>(null);

  useEffect(() => {
    function close(focusTrigger: boolean) {
      const details = ref.current;
      if (!details?.open) return;
      details.open = false;
      if (focusTrigger) details.querySelector("summary")?.focus();
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") close(true);
    }
    function onPointer(event: PointerEvent) {
      if (ref.current && !ref.current.contains(event.target as Node)) close(false);
    }
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointer);
    };
  }, []);

  return (
    <details ref={ref} className="relative">
      <summary
        aria-label="Menú de la cuenta"
        className="grid size-11 cursor-pointer list-none place-items-center rounded-full [&::-webkit-details-marker]:hidden"
      >
        <span aria-hidden="true" className="grid size-8 place-items-center rounded-full bg-primary/10 text-sm font-bold text-primary">
          {initial}
        </span>
      </summary>
      <div className="absolute right-0 z-30 mt-2 grid w-56 gap-2 rounded-card border border-border bg-card p-3 shadow-card">
        <p className="truncate px-1 text-sm font-semibold" title={displayName}>{displayName}</p>
        <Link href="/espacio/ajustes" onClick={() => { if (ref.current) ref.current.open = false; }}
          className="flex min-h-11 items-center gap-2 rounded-control px-4 text-sm font-semibold text-primary hover:bg-primary/10">
          <Settings size={15} aria-hidden="true" /> Ajustes
        </Link>
        <form action="/auth/signout" method="post">
          <Button type="submit" variant="quiet" size="md" className="w-full justify-start">
            <LogOut size={15} aria-hidden="true" /> Salir
          </Button>
        </form>
      </div>
    </details>
  );
}
