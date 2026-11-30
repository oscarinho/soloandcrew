"use client";

import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { EMAIL_MAX, INVITABLE_ROLES, ROLE_LABELS } from "@/lib/equipo/validation";
import { createInvite, removeMember, type InviteState } from "./actions";

export function InviteForm({ workspaceId }: { workspaceId: string }) {
  const [state, action, pending] = useActionState<InviteState, FormData>(createInvite, {});
  const [copied, setCopied] = useState(false);

  async function copy(link: string) {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="form-card">
      <h2>Invitar</h2>
      {state.link ? (
        <div role="status">
          <p>Invitación creada para {state.email}.</p>
          <p>
            <strong>Este enlace solo se muestra ahora. Envíalo tú por WhatsApp o correo.</strong>
          </p>
          <code className="my-2 block rounded-control bg-muted p-3 font-mono text-xs break-all">{state.link}</code>
          <Button onClick={() => copy(state.link!)}>{copied ? "Copiado" : "Copiar"}</Button>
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
            Correo
            <input name="email" type="email" required maxLength={EMAIL_MAX} autoComplete="off" />
          </label>
          <label className="field-stack">
            Rol
            <select name="role" defaultValue="contractor">
              {INVITABLE_ROLES.map((role) => (
                <option key={role} value={role}>
                  {ROLE_LABELS[role]}
                </option>
              ))}
            </select>
          </label>
          <button type="submit" disabled={pending}>
            {pending ? "Creando…" : "Crear enlace de invitación"}
          </button>
        </form>
      )}
    </div>
  );
}

export function RemoveMemberButton({ membershipId, name }: { membershipId: string; name: string }) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="secondary" size="sm">
          Quitar acceso
        </Button>
      </DialogTrigger>
      <DialogContent title="Quitar acceso" description={`Confirmar quitar el acceso de ${name}`}>
        <p className="my-4">
          {name} dejará de ver este espacio y sus tokens de agente quedarán revocados. Puedes volver a invitarlo después.
        </p>
        <form action={removeMember} className="flex justify-end gap-2">
          <input type="hidden" name="membership_id" value={membershipId} />
          <DialogClose asChild>
            <Button variant="secondary">Cancelar</Button>
          </DialogClose>
          <Button type="submit" variant="destructive">
            Quitar acceso
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
