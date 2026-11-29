"use client";

import dynamic from "next/dynamic";
import type { EditorProps } from "./editor";

// Excalidraw usa window y canvas: solo en el navegador. Las fuentes se sirven
// desde public/excalidraw/fonts (sin CDN); la ruta se fija antes de cargar el paquete.
const Editor = dynamic(async () => {
  (window as Window & { EXCALIDRAW_ASSET_PATH?: string }).EXCALIDRAW_ASSET_PATH = "/excalidraw/";
  return (await import("./editor")).Editor;
}, {
  ssr: false,
  loading: () => <p role="status" className="p-6 text-sm text-muted-foreground">Cargando pizarra…</p>,
});

export function WhiteboardView(props: EditorProps) {
  return <Editor {...props} />;
}
