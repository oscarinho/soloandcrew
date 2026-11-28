"use client";

import { useActionState } from "react";
import { createBoard } from "./actions";

export function NewBoard() {
  const [result, submit, pending] = useActionState(createBoard, {});
  return (
    <form action={submit}>
      <label>Nombre del tablero <input name="name" maxLength={120} required disabled={pending} /></label>{" "}
      <button disabled={pending}>Nuevo tablero</button>
      {result.error && <p role="alert">{result.error}</p>}
    </form>
  );
}
