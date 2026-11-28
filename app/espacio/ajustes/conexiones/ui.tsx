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

const box = { border: "1px solid #ddd", borderRadius: 8, padding: "1rem", marginBottom: "1rem", maxWidth: 640 };
const field = { display: "grid", gap: "0.25rem", marginBottom: "0.75rem" };
const code = {
  display: "block",
  padding: "0.5rem",
  background: "#f6f6f6",
  border: "1px solid #ddd",
  borderRadius: 4,
  overflowWrap: "anywhere" as const,
  fontFamily: "ui-monospace, monospace",
  fontSize: "0.85rem",
};

export function CreateTokenForm({ workspaceId }: { workspaceId: string }) {
  const [state, action, pending] = useActionState<CreateTokenState, FormData>(createToken, {});

  return (
    <div style={box}>
      <h2>Crear token</h2>
      {state.token ? (
        <div role="status">
          <p>
            Token «{state.name}» creado. <strong>Cópialo ahora: no se volverá a mostrar.</strong> Si lo pierdes,
            revócalo y crea otro.
          </p>
          <code style={code}>{state.token}</code>
          <p>Para conectarlo a Claude Code, ejecuta en tu terminal:</p>
          <code style={code}>{claudeMcpAddCommand(state.token)}</code>
          <p>Guárdalo como una contraseña. Quien lo tenga puede leer lo mismo que tú en este espacio.</p>
        </div>
      ) : (
        <form action={action}>
          <input type="hidden" name="workspace_id" value={workspaceId} />
          {state.error && (
            <p role="alert" style={{ color: "#b00" }}>
              {state.error}
            </p>
          )}
          <label style={field}>
            Nombre
            <input name="name" required maxLength={TOKEN_NAME_MAX} placeholder="Claude Code en mi portátil" />
          </label>
          <label style={field}>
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
          <button type="submit" disabled={pending}>
            {pending ? "Creando…" : "Crear token"}
          </button>
        </form>
      )}
    </div>
  );
}
