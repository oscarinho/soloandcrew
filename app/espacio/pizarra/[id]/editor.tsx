"use client";

import "@excalidraw/excalidraw/index.css";
import { Excalidraw, exportToBlob, exportToSvg, getSceneVersion } from "@excalidraw/excalidraw";
import type { ExcalidrawImperativeAPI, ExcalidrawInitialDataState, ExcalidrawProps } from "@excalidraw/excalidraw/types";
import { AlertCircle, Download, RotateCw } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { sanitizeScene, SceneError, type Scene } from "@/lib/pizarra/scene";
import { saveWhiteboardScene } from "../actions";
import { DrawPrompt } from "./draw-prompt";

export type EditorProps = { id: string; title: string; scene: Scene; version: number; readOnly: boolean };

type OnChange = NonNullable<ExcalidrawProps["onChange"]>;
type Elements = Parameters<OnChange>[0];
type AppStateArg = Parameters<OnChange>[1];
type Files = Parameters<OnChange>[2];
type Snapshot = { elements: Elements; appState: AppStateArg; files: Files; signature: string };
type Status = "saved" | "saving" | "conflict" | "too_large" | "error";

const SAVE_DELAY_MS = 2000;
const statusText: Record<Status, string> = {
  saved: "Guardado",
  saving: "Guardando…",
  conflict: "Conflicto",
  too_large: "La pizarra es demasiado grande",
  error: "No se pudo guardar",
};

// Cambia cuando cambia algo que se guarda; no con zoom, selección ni scroll.
function elementsSignature(elements: Elements | Scene["elements"]) {
  return String(getSceneVersion(elements as Elements));
}

function signature(elements: Elements, appState: AppStateArg, files: Files) {
  return [elementsSignature(elements), Object.keys(files).sort().join(","),
    appState.viewBackgroundColor, appState.gridSize, appState.theme].join("|");
}

function fileName(title: string) {
  return title.replace(/[\\/:*?"<>|\p{Cc}]+/gu, "-").trim().slice(0, 100) || "pizarra";
}

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function Editor({ id, title, scene, version, readOnly }: EditorProps) {
  const [status, setStatus] = useState<Status>("saved");
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState(false);
  const [initialData] = useState<ExcalidrawInitialDataState>(() => ({
    elements: scene.elements as unknown as ExcalidrawInitialDataState["elements"],
    appState: scene.appState,
    files: scene.files as unknown as ExcalidrawInitialDataState["files"],
    scrollToContent: true,
  }));
  const [initialElements] = useState(() => elementsSignature(scene.elements));

  const api = useRef<ExcalidrawImperativeAPI | null>(null);
  const expected = useRef(version);
  const saved = useRef<string | null>(null);
  const latest = useRef<Snapshot | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const saving = useRef(false);
  const queued = useRef(false);
  const conflict = useRef(false);

  async function flush() {
    clearTimeout(timer.current);
    if (saving.current) {
      queued.current = true;
      return;
    }
    const snapshot = latest.current;
    if (!snapshot || conflict.current || snapshot.signature === saved.current) return;

    let clean: Scene;
    try {
      clean = sanitizeScene({ elements: snapshot.elements, appState: snapshot.appState, files: snapshot.files });
    } catch (error) {
      setStatus(error instanceof SceneError && error.reason === "too_large" ? "too_large" : "error");
      return;
    }

    saving.current = true;
    setStatus("saving");
    try {
      const result = await saveWhiteboardScene(id, expected.current, clean);
      if (result.version) {
        expected.current = result.version;
        saved.current = snapshot.signature;
        setStatus(latest.current?.signature === snapshot.signature ? "saved" : "saving");
      } else if (result.conflict) {
        conflict.current = true;
        setStatus("conflict");
      } else {
        setStatus(result.tooLarge ? "too_large" : "error");
      }
    } catch {
      setStatus("error");
    } finally {
      saving.current = false;
      if (queued.current && !conflict.current) {
        queued.current = false;
        void flush();
      }
    }
  }

  const onChange: OnChange = (elements, appState, files) => {
    if (readOnly || conflict.current) return;
    const current = signature(elements, appState, files);
    // El primer aviso del editor es la escena recién cargada: es la línea base, no un cambio.
    if (saved.current === null && elementsSignature(elements) === initialElements) {
      saved.current = current;
      return;
    }
    if (current === saved.current) return;
    latest.current = { elements, appState, files, signature: current };
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), SAVE_DELAY_MS);
  };

  useEffect(() => {
    if (readOnly) return;
    const pending = () => !conflict.current && latest.current !== null && latest.current.signature !== saved.current;
    const warn = (event: BeforeUnloadEvent) => {
      if (pending()) event.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => {
      window.removeEventListener("beforeunload", warn);
      clearTimeout(timer.current);
      // Navegación dentro de la app antes de que venza el retardo: guarda lo pendiente.
      if (pending()) void flush();
    };
    // flush solo lee refs; se registra una vez por pizarra.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [readOnly]);

  async function exportImage(kind: "png" | "svg") {
    const editor = api.current;
    if (!editor) return;
    setExporting(true);
    setExportError(false);
    try {
      const options = {
        elements: editor.getSceneElements(),
        appState: { ...editor.getAppState(), exportBackground: true },
        files: editor.getFiles(),
      };
      const blob = kind === "png"
        ? await exportToBlob({ ...options, mimeType: "image/png" })
        : new Blob([(await exportToSvg(options)).outerHTML], { type: "image/svg+xml" });
      download(blob, `${fileName(title)}.${kind}`);
    } catch {
      setExportError(true);
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="grid min-w-0 gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 flex-wrap items-baseline gap-x-3">
          <h1 className="min-w-0 truncate text-2xl font-semibold">{title}</h1>
          <span role="status" className="text-sm text-muted-foreground">{readOnly ? "Solo lectura" : statusText[status]}</span>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" size="sm" disabled={exporting} onClick={() => void exportImage("png")}>
            <Download size={14} aria-hidden="true" /> Exportar PNG
          </Button>
          <Button variant="secondary" size="sm" disabled={exporting} onClick={() => void exportImage("svg")}>
            <Download size={14} aria-hidden="true" /> Exportar SVG
          </Button>
        </div>
      </div>

      {status === "conflict" && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-destructive/25 bg-card p-4">
          <p className="flex items-center gap-2 text-sm font-medium text-destructive">
            <AlertCircle size={18} aria-hidden="true" />
            Otra pestaña o persona guardó esta pizarra antes. Tus cambios de aquí no se guardaron.
          </p>
          <Button variant="secondary" size="sm" onClick={() => window.location.reload()}>
            <RotateCw size={14} aria-hidden="true" /> Recargar
          </Button>
        </div>
      )}
      {status === "too_large" && (
        <p role="alert" className="rounded-card border border-destructive/25 bg-card p-4 text-sm font-medium text-destructive">
          La pizarra es demasiado grande. Quita imágenes o elementos para que se pueda guardar (máximo 5 MB).
        </p>
      )}
      {status === "error" && (
        <p role="alert" className="text-sm text-destructive">No se pudo guardar la pizarra. Se reintentará con el próximo cambio.</p>
      )}
      {exportError && <p role="alert" className="text-sm text-destructive">No se pudo exportar la imagen.</p>}

      {!readOnly && <DrawPrompt getApi={() => api.current} />}

      <div className="canvas-boundary h-[calc(100dvh-14rem)] min-h-[28rem] min-w-0 overflow-hidden rounded-card border border-border">
        <Excalidraw
          initialData={initialData}
          excalidrawAPI={(instance) => { api.current = instance; }}
          onChange={onChange}
          viewModeEnabled={readOnly}
          langCode="es-ES"
          name={title}
        />
      </div>
    </div>
  );
}
