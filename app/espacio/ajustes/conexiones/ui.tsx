"use client";

import { useActionState } from "react";
import { GRANT_OPTIONS } from "@/lib/mcp/permissions";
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
          <p>Guárdalo como una contraseña. Quien lo tenga puede usar los permisos que elegiste para este espacio.</p>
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
          <fieldset className="space-y-2">
            <legend>Permisos opcionales</legend>
            {GRANT_OPTIONS.map(({ arg, label }) => (
              <label className="flex items-center gap-2" key={arg}><input type="checkbox" name={arg} />{label}</label>
            ))}
          </fieldset>
          <button type="submit" disabled={pending}>
            {pending ? "Creando…" : "Crear token"}
          </button>
        </form>
      )}
    </div>
  );
}
