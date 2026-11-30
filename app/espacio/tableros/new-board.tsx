"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { createBoard } from "./actions";

export function NewBoard() {
  const [result, submit, pending] = useActionState(createBoard, {});
  return (
    <form action={submit} className="flex flex-wrap items-end gap-2">
      <label className="grid gap-1 text-sm">Nombre del tablero <Input name="name" maxLength={120} required disabled={pending} /></label>
      <Button type="submit" disabled={pending}>Nuevo tablero</Button>
      {result.error && <p className="w-full text-sm text-destructive" role="alert">{result.error}</p>}
    </form>
  );
}
