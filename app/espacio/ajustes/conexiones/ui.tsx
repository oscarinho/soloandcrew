"use client";

import { useActionState } from "react";
import {
  TOKEN_DAYS_DEFAULT,
  TOKEN_DAYS_MAX,
  TOKEN_DAYS_MIN,
  TOKEN_NAME_MAX,
  claudeMcpAddCommand,
} from "@/lib/mcp/connections";
import { createToken, type CreateTokenState } from "./actions";

export function CreateTokenForm({ workspaceId }: { workspaceId: string }) {
  const [state, action, pending] = useActionState<CreateTokenState, FormData>(createToken, {});

  return (
    <div className="form-card">
      <h2>Crear token</h2>
      {state.token ? (
        <div role="status">
          <p>
            Token «{state.name}» creado. <strong>Cópialo ahora: no se volverá a mostrar.</strong> Si lo pierdes,
            revócalo y crea otro.
          </p>
          <code className="my-2 block rounded-control bg-muted p-3 font-mono text-xs break-all">{state.token}</code>
          <p>Para conectarlo a Claude Code, ejecuta en tu terminal:</p>
          <code className="my-2 block rounded-control bg-muted p-3 font-mono text-xs break-all">{claudeMcpAddCommand(state.token)}</code>
          <p>Guárdalo como una contraseña. Quien lo tenga puede leer lo mismo que tú en este espacio.</p>
        </div>
      ) : (
        <form action={action}>
          <input type="hidden" name="workspace_id" value={workspaceId} />
          {state.error && (
            <p role="alert" className="notice-error">
              {state.error}
            </p>
          )}
          <label className="field-stack">
            Nombre
            <input name="name" required maxLength={TOKEN_NAME_MAX} placeholder="Claude Code en mi portátil" />
          </label>
          <label className="field-stack">
            Vigencia (días)
            <input
              name="days"
              type="number"
              required
              min={TOKEN_DAYS_MIN}
              max={TOKEN_DAYS_MAX}
              defaultValue={TOKEN_DAYS_DEFAULT}
            />
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" name="can_propose" />
            Permitir que proponga tareas (las apruebas tú)
          </label>
          <button type="submit" disabled={pending}>
            {pending ? "Creando…" : "Crear token"}
          </button>
        </form>
      )}
    </div>
  );
}
