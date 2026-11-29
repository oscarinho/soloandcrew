"use client";

// Texto y canal con contador de caracteres en vivo (E1). El servidor vuelve a
// validar el límite con lib/content/validation.
import { useState } from "react";
import { BODY_MAX, CHANNEL_LABEL, CHANNELS, counterFor, counterLabel, type Channel } from "@/lib/content/validation";

const field = { display: "grid", gap: "0.25rem", marginBottom: "0.75rem" } as const;

export function BodyEditor({ body, channel }: { body: string; channel: Channel }) {
  const [text, setText] = useState(body);
  const [ch, setCh] = useState<Channel>(channel);
  const c = counterFor(text, ch);
  return (
    <>
      <label style={field}>
        Canal
        <select name="channel" value={ch} onChange={(e) => setCh(e.currentTarget.value as Channel)}>
          {CHANNELS.map((k) => (
            <option key={k} value={k}>
              {CHANNEL_LABEL[k]}
            </option>
          ))}
        </select>
      </label>
      <label style={field}>
        Texto
        <textarea
          name="body"
          rows={10}
          maxLength={BODY_MAX}
          value={text}
          onChange={(e) => setText(e.currentTarget.value)}
          aria-describedby="contador"
        />
        <small id="contador" aria-live="polite" style={{ color: c.over ? "#b00" : "#555" }}>
          {counterLabel(c)}
          {c.over && ` · te pasas por ${-(c.remaining ?? 0)}`}
        </small>
      </label>
    </>
  );
}
