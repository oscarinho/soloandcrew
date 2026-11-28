import type { Enums } from "@/lib/supabase/types";

export const IDENTITY_BUCKET = "identity-vault";
export const IDENTITY_MAX_BYTES = 50 * 1024 * 1024;

const mimes = {
  photo: ["image/jpeg", "image/png", "image/webp", "image/heic"],
  video: ["video/mp4", "video/quicktime", "video/webm"],
  voice: ["audio/mpeg", "audio/mp4", "audio/wav", "audio/webm", "audio/ogg"],
} satisfies Record<Enums<"identity_kind">, readonly string[]>;

export function identityMimes(kind: Enums<"identity_kind">): readonly string[] {
  return mimes[kind];
}

export function validateIdentityFile(kind: Enums<"identity_kind">, mime: string, size: number): string | null {
  if (!Object.hasOwn(mimes, kind) || !mimes[kind].includes(mime)) return "El formato no corresponde a esta sección.";
  if (!Number.isInteger(size) || size <= 0 || size > IDENTITY_MAX_BYTES) {
    return "El archivo debe pesar entre 1 byte y 50 MiB.";
  }
  return null;
}
