// Exportación del lienzo a PNG o JPG. Se ejecuta en el navegador con el nodo de Konva
// (capa del dibujo, sin el transformador). La Server Action registra el archivo en la Biblioteca.
export type ExportFormat = "png" | "jpg";
export const JPG_QUALITY = 0.92;

type BlobConfig = {
  x: number; y: number; width: number; height: number; pixelRatio: number; mimeType: string; quality?: number;
  callback: (blob: Blob | null) => void;
};
export type ExportableNode = { toBlob: (config: BlobConfig) => unknown };

export function exportMime(format: ExportFormat): "image/png" | "image/jpeg" {
  return format === "png" ? "image/png" : "image/jpeg";
}

export function isExportFormat(value: unknown): value is ExportFormat {
  return value === "png" || value === "jpg";
}

// scale: escala con la que se muestra el lienzo; se exporta al tamaño real del diseño.
export function exportOptions(format: ExportFormat, doc: { width: number; height: number }, scale: number) {
  if (!(scale > 0)) throw new Error("Escala no válida");
  return {
    x: 0, y: 0, width: doc.width * scale, height: doc.height * scale, pixelRatio: 1 / scale,
    mimeType: exportMime(format), ...(format === "jpg" ? { quality: JPG_QUALITY } : {}),
  };
}

export function exportCanvas(node: ExportableNode, format: ExportFormat, doc: { width: number; height: number }, scale: number) {
  return new Promise<Blob>((resolve, reject) => {
    node.toBlob({
      ...exportOptions(format, doc, scale),
      callback: (blob) => (blob ? resolve(blob) : reject(new Error("No se pudo exportar el lienzo."))),
    });
  });
}

export function exportFileName(title: string, format: ExportFormat): string {
  return `${title.trim() || "diseno"}.${format}`;
}
