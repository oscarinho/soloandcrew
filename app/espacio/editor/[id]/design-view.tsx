"use client";

import dynamic from "next/dynamic";
import type { CanvasEditorProps } from "./canvas-editor";

// Konva usa window y canvas: solo en el navegador.
const CanvasEditor = dynamic(async () => (await import("./canvas-editor")).CanvasEditor, {
  ssr: false,
  loading: () => <p role="status" className="p-6 text-sm text-muted-foreground">Cargando editor…</p>,
});

export function DesignView(props: CanvasEditorProps) {
  return <CanvasEditor {...props} />;
}
