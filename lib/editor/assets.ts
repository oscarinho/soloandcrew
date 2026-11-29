// Imágenes del editor en Storage. Rutas workspace_id/design_id/archivo (ver la migración de E2).
export const DESIGN_BUCKET = "design-assets";
export const DESIGN_MIMES = ["image/png", "image/jpeg"] as const;
export const MAX_DESIGN_ASSET_BYTES = 20 * 1024 * 1024;
// Buckets de los que una capa de imagen puede tomar su archivo.
export const IMAGE_BUCKETS = [DESIGN_BUCKET, "media-library", "gen-output"] as const;
export type ImageBucket = (typeof IMAGE_BUCKETS)[number];

export function validateDesignAsset({ type, size }: { type: string; size: number }): string | null {
  if (!(DESIGN_MIMES as readonly string[]).includes(type)) return "Solo se admiten imágenes PNG o JPG.";
  if (!Number.isInteger(size) || size <= 0 || size > MAX_DESIGN_ASSET_BYTES) return "La imagen debe pesar hasta 20 MiB.";
  return null;
}

export function designAssetPath(workspaceId: string, designId: string, fileId: string, mime: string): string {
  return `${workspaceId}/${designId}/${fileId}.${mime === "image/png" ? "png" : "jpg"}`;
}
