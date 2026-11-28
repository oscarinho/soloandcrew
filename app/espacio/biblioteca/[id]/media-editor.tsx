"use client";

import { useActionState, useState } from "react";
import { deleteMedia, editMedia, setMediaArchived } from "../actions";

export function MediaEditor({ id, title, description, tags, archived }: {
  id: string;
  title: string;
  description: string;
  tags: string;
  archived: boolean;
}) {
  const [draftTitle, setTitle] = useState(title);
  const [draftDescription, setDescription] = useState(description);
  const [draftTags, setTags] = useState(tags);
  const [edit, submitEdit, editing] = useActionState(editMedia.bind(null, id, tags), {});
  const [archive, submitArchive, archiving] = useActionState(setMediaArchived.bind(null, id, !archived), {});
  const [remove, submitDelete, deleting] = useActionState(deleteMedia.bind(null, id), {});
  const pending = editing || archiving || deleting;

  return (
    <section style={{ margin: "1.5rem 0" }}>
      <h2>Editar archivo</h2>
      <form action={submitEdit}>
        <fieldset disabled={pending} style={{ display: "grid", gap: "0.75rem", maxWidth: "40rem" }}>
          <label style={{ display: "grid" }}>Título
            <input name="title" value={draftTitle} onChange={(event) => setTitle(event.target.value)} required />
          </label>
          <label style={{ display: "grid" }}>Descripción
            <textarea name="description" value={draftDescription} onChange={(event) => setDescription(event.target.value)} rows={4} />
          </label>
          <label style={{ display: "grid" }}>Etiquetas separadas por comas
            <input name="tags" value={draftTags} onChange={(event) => setTags(event.target.value)} />
          </label>
          <div><button type="submit">Guardar cambios</button></div>
        </fieldset>
        <p role="status">{edit.error ?? edit.message}</p>
      </form>
      <div style={{ display: "flex", gap: "0.75rem" }}>
        <form action={submitArchive}>
          <button type="submit" disabled={pending}>{archived ? "Desarchivar" : "Archivar"}</button>
          <p role="status">{archive.error ?? archive.message}</p>
        </form>
        <form action={submitDelete} onSubmit={(event) => {
          if (!window.confirm("¿Borrar este archivo de forma permanente?")) event.preventDefault();
        }}>
          <button type="submit" disabled={pending}>Borrar archivo</button>
          <p role="status">{remove.error}</p>
        </form>
      </div>
    </section>
  );
}
