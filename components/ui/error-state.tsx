"use client";

import { AlertCircle, RotateCw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { Button } from "./button";

export function ErrorState({ message = "No se pudieron cargar las tareas." }: { message?: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  return (
    <div className="my-4 flex flex-wrap items-center justify-between gap-3 rounded-card border border-destructive/25 bg-card p-4">
      <p role="alert" className="flex items-center gap-2 text-sm font-medium text-destructive">
        <AlertCircle size={18} aria-hidden="true" /> {message}
      </p>
      <Button variant="secondary" size="sm" disabled={pending} onClick={() => startTransition(() => router.refresh())}>
        <RotateCw size={14} aria-hidden="true" />
        {pending ? "Cargando…" : "Reintentar"}
      </Button>
    </div>
  );
}
