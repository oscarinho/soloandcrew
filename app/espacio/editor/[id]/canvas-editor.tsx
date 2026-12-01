"use client";

import type Konva from "konva";
import {
  AlertCircle, ArrowDown, ArrowUp, Circle, Download, FileJson, ImagePlus, Lock, Minus, RotateCw, Square, Trash2, Type, Unlock,
} from "lucide-react";
import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { Ellipse, Group, Image as KonvaImage, Layer as KonvaLayer, Line, Rect, Stage, Text, Transformer } from "react-konva";
import { Button } from "@/components/ui/button";
import { Input, Select, Textarea } from "@/components/ui/input";
import { DESIGN_BUCKET, designAssetPath, validateDesignAsset, type ImageBucket } from "@/lib/editor/assets";
import { exportCanvas, exportMime, type ExportFormat } from "@/lib/editor/export";
import { FONTS, DEFAULT_FONT } from "@/lib/editor/fonts";
import type { ImportItem } from "@/lib/editor/import";
import {
  DESIGN_TITLE_MAX, DocumentError, sanitizeDocument, type DesignDocument, type Layer, type ShapeLayer, type TextLayer,
} from "@/lib/editor/schema";
import { createClient } from "@/lib/supabase/client";
import { finishExport, saveDesignDocument, startExport } from "../actions";
import { DesignPrompt } from "./design-prompt";
import { ApplyTemplateDialog, ColorField, ImportDialog, SaveTemplateDialog } from "./editor-dialogs";

export type CanvasEditorProps = {
  id: string; workspaceId: string; title: string; document: DesignDocument; version: number; readOnly: boolean; manage: boolean;
};

type Status = "saved" | "saving" | "conflict" | "too_large" | "error";
const SAVE_DELAY_MS = 1500;
const SIGNED_URL_SECONDS = 3600;
const statusText: Record<Status, string> = {
  saved: "Guardado", saving: "Guardando…", conflict: "Conflicto", too_large: "No guardado: supera 5 MB", error: "No se pudo guardar",
};

const imageKey = (layer: Layer) => layer.type !== "image" ? "" : "src" in layer ? layer.src : `${layer.bucket}/${layer.path}`;
const newId = () => crypto.randomUUID();

function layerLabel(layer: Layer) {
  if (layer.type === "text") return layer.text.trim().slice(0, 28) || "Texto";
  if (layer.type === "image") return "Imagen";
  return { rect: "Rectángulo", ellipse: "Elipse", line: "Línea" }[layer.shape];
}

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function fileBase(title: string) {
  return title.replace(/[\\/:*?"<>|\p{Cc}]+/gu, "-").trim().slice(0, 100) || "diseno";
}

function loadImage(src: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new window.Image();
    // Sin crossOrigin el lienzo queda «contaminado» y no se puede exportar.
    if (!src.startsWith("data:") && !src.startsWith("blob:")) image.crossOrigin = "anonymous";
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("No se pudo cargar la imagen."));
    image.src = src;
  });
}

// Normaliza la rotación de Konva al rango 0–360 que acepta el esquema.
const angle = (value: number) => Math.round((((value % 360) + 360) % 360) * 100) / 100;

function LayerNode({ layer, image, editable, onSelect, onChange }: {
  layer: Layer; image?: HTMLImageElement; editable: boolean; onSelect: () => void; onChange: (patch: Partial<Layer>) => void;
}) {
  const { width, height } = layer;
  return (
    <Group id={layer.id} x={layer.x} y={layer.y} rotation={layer.rotation} draggable={editable && !layer.locked}
      onMouseDown={onSelect} onTap={onSelect}
      onDragEnd={(event) => onChange({ x: event.target.x(), y: event.target.y() })}
      onTransformEnd={(event) => {
        const node = event.target;
        const patch = {
          x: node.x(), y: node.y(), rotation: angle(node.rotation()),
          width: Math.max(4, width * node.scaleX()), height: Math.max(4, height * node.scaleY()),
        };
        node.scaleX(1);
        node.scaleY(1);
        onChange(patch);
      }}>
      {/* Zona de clic transparente para que toda la caja se pueda seleccionar. */}
      <Rect width={width} height={height} fill="rgba(0,0,0,0)" />
      {layer.type === "text" && (
        <Text text={layer.text} width={width} height={height} fontFamily={layer.fontFamily} fontSize={layer.fontSize}
          fontStyle={layer.fontWeight} fill={layer.fill} align={layer.align} wrap="word" />
      )}
      {layer.type === "image" && (image
        ? <KonvaImage image={image} width={width} height={height} />
        : <Rect width={width} height={height} fill="#e5e7eb" />)}
      {layer.type === "shape" && layer.shape === "rect" && (
        <Rect width={width} height={height} fill={layer.fill} stroke={layer.stroke} strokeWidth={layer.strokeWidth} />
      )}
      {layer.type === "shape" && layer.shape === "ellipse" && (
        <Ellipse x={width / 2} y={height / 2} radiusX={width / 2} radiusY={height / 2}
          fill={layer.fill} stroke={layer.stroke} strokeWidth={layer.strokeWidth} />
      )}
      {layer.type === "shape" && layer.shape === "line" && (
        <Line points={[0, height / 2, width, height / 2]} stroke={layer.stroke} strokeWidth={Math.max(1, layer.strokeWidth)} />
      )}
    </Group>
  );
}

export function CanvasEditor({ id, workspaceId, title: initialTitle, document: initial, version, readOnly, manage }: CanvasEditorProps) {
  const [doc, setDoc] = useState(initial);
  const [title, setTitle] = useState(initialTitle);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [status, setStatus] = useState<Status>("saved");
  const [notice, setNotice] = useState<{ text: string; error?: boolean }>();
  const [busy, setBusy] = useState(false);
  const [images, setImages] = useState<Map<string, HTMLImageElement>>(() => new Map());
  const [boxWidth, setBoxWidth] = useState(0);

  const box = useRef<HTMLDivElement>(null);
  const drawing = useRef<Konva.Layer>(null);
  const transformer = useRef<Konva.Transformer>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const expected = useRef(version);
  // Misma instancia en latest y savedRef: sin cambios, no hay nada que guardar.
  const [baseline] = useState(() => ({ doc: initial, title: initialTitle }));
  const latest = useRef(baseline);
  const savedRef = useRef(baseline);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const saving = useRef(false);
  const queued = useRef(false);
  const conflict = useRef(false);
  const requested = useRef(new Set<string>());

  const scale = boxWidth > 0 ? Math.min(1, boxWidth / doc.width, 720 / doc.height) : 0;
  const selected = doc.layers.find((layer) => layer.id === selectedId) ?? null;

  async function flush() {
    clearTimeout(timer.current);
    if (saving.current) {
      queued.current = true;
      return;
    }
    const snapshot = latest.current;
    if (conflict.current || snapshot === savedRef.current) return;
    try {
      sanitizeDocument(snapshot.doc);
    } catch (error) {
      setStatus(error instanceof DocumentError && error.reason === "too_large" ? "too_large" : "error");
      return;
    }
    saving.current = true;
    setStatus("saving");
    try {
      const result = await saveDesignDocument(id, expected.current, snapshot.title, snapshot.doc);
      if (result.version) {
        expected.current = result.version;
        savedRef.current = snapshot;
        setStatus(latest.current === snapshot ? "saved" : "saving");
      } else if (result.conflict) {
        conflict.current = true;
        setStatus("conflict");
      } else {
        setStatus(result.tooLarge ? "too_large" : "error");
        if (result.error) setNotice({ text: result.error, error: true });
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

  function commit(next: { doc?: DesignDocument; title?: string }) {
    if (readOnly || conflict.current) return;
    const snapshot = { doc: next.doc ?? latest.current.doc, title: next.title ?? latest.current.title };
    latest.current = snapshot;
    if (next.doc) setDoc(next.doc);
    if (next.title !== undefined) setTitle(next.title);
    clearTimeout(timer.current);
    if (snapshot.title.trim()) timer.current = setTimeout(() => void flush(), SAVE_DELAY_MS);
  }

  const setLayers = (layers: Layer[]) => commit({ doc: { ...latest.current.doc, layers } });
  const patchLayer = (layerId: string, patch: Partial<Layer>) =>
    setLayers(latest.current.doc.layers.map((layer) => layer.id === layerId ? { ...layer, ...patch } as Layer : layer));

  // Ancho disponible para el lienzo.
  useEffect(() => {
    const element = box.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => setBoxWidth(Math.floor(entry.contentRect.width)));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  // Carga las imágenes de las capas: data-URL directo; Storage con URL firmada (la RLS decide).
  useEffect(() => {
    const pending = doc.layers.filter((layer) => layer.type === "image" && !requested.current.has(imageKey(layer)));
    if (!pending.length) return;
    for (const layer of pending) requested.current.add(imageKey(layer));
    const remember = (key: string, image: HTMLImageElement) => setImages((current) => new Map(current).set(key, image));
    const byBucket = new Map<ImageBucket, string[]>();
    for (const layer of pending) {
      if (layer.type !== "image") continue;
      if ("src" in layer) void loadImage(layer.src).then((image) => remember(layer.src, image)).catch(() => undefined);
      else byBucket.set(layer.bucket, [...(byBucket.get(layer.bucket) ?? []), layer.path]);
    }
    const storage = createClient().storage;
    for (const [bucket, paths] of byBucket) {
      void storage.from(bucket).createSignedUrls(paths, SIGNED_URL_SECONDS).then(({ data }) => {
        for (const item of data ?? []) {
          if (item.path && item.signedUrl) {
            const key = `${bucket}/${item.path}`;
            void loadImage(item.signedUrl).then((image) => remember(key, image)).catch(() => undefined);
          }
        }
      });
    }
  }, [doc.layers]);

  // El transformador sigue a la capa seleccionada (si no está bloqueada).
  useEffect(() => {
    const tr = transformer.current;
    if (!tr) return;
    const node = selected && !selected.locked ? tr.getStage()?.findOne(`#${selected.id}`) : undefined;
    tr.nodes(node ? [node] : []);
    tr.getLayer()?.batchDraw();
  }, [selected, scale]);

  useEffect(() => {
    if (readOnly) return;
    const pending = () => !conflict.current && latest.current !== savedRef.current;
    const warn = (event: BeforeUnloadEvent) => {
      if (pending()) event.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => {
      window.removeEventListener("beforeunload", warn);
      clearTimeout(timer.current);
      if (pending()) void flush();
    };
    // flush solo lee refs; se registra una vez por diseño.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [readOnly]);

  function addLayer(layer: Layer) {
    setLayers([...latest.current.doc.layers, layer]);
    setSelectedId(layer.id);
  }

  const center = (width: number, height: number) => ({
    x: Math.round((doc.width - width) / 2), y: Math.round((doc.height - height) / 2), width, height, rotation: 0,
  });

  function addText() {
    const width = Math.round(doc.width * 0.7);
    addLayer({
      id: newId(), type: "text", ...center(width, Math.round(doc.width * 0.15)), text: "Escribe aquí",
      fontFamily: DEFAULT_FONT, fontSize: Math.max(12, Math.round(doc.width / 16)), fontWeight: "bold", fill: "#1f2937", align: "center",
    });
  }

  function addShape(shape: ShapeLayer["shape"]) {
    const size = Math.round(Math.min(doc.width, doc.height) * 0.4);
    addLayer({
      id: newId(), type: "shape", shape, ...center(size, shape === "line" ? 24 : size),
      fill: "#2563eb", stroke: "#1f2937", strokeWidth: shape === "line" ? 6 : 0,
    });
  }

  async function addImage(ref: { bucket: ImageBucket; path: string }, url: string) {
    try {
      const image = await loadImage(url);
      const key = `${ref.bucket}/${ref.path}`;
      requested.current.add(key);
      setImages((current) => new Map(current).set(key, image));
      const fit = Math.min(1, (doc.width * 0.6) / image.naturalWidth, (doc.height * 0.6) / image.naturalHeight);
      addLayer({ id: newId(), type: "image", ...ref, ...center(Math.round(image.naturalWidth * fit), Math.round(image.naturalHeight * fit)) });
    } catch {
      setNotice({ text: "No se pudo cargar la imagen.", error: true });
    }
  }

  async function pickImport(item: ImportItem) {
    if (!item.url) return setNotice({ text: "No se pudo abrir esa imagen.", error: true });
    await addImage({ bucket: item.bucket, path: item.path }, item.url);
  }

  async function upload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    const invalid = validateDesignAsset(file);
    if (invalid) return setNotice({ text: invalid, error: true });
    setBusy(true);
    setNotice(undefined);
    try {
      const path = designAssetPath(workspaceId, id, crypto.randomUUID(), file.type);
      const { error } = await createClient().storage.from(DESIGN_BUCKET).upload(path, file, { contentType: file.type });
      if (error) return setNotice({ text: "No se pudo subir la imagen.", error: true });
      const local = URL.createObjectURL(file);
      await addImage({ bucket: DESIGN_BUCKET, path }, local);
      URL.revokeObjectURL(local);
    } finally {
      setBusy(false);
    }
  }

  function move(direction: 1 | -1) {
    if (!selected) return;
    const layers = [...doc.layers];
    const index = layers.findIndex((layer) => layer.id === selected.id);
    const target = index + direction;
    if (target < 0 || target >= layers.length) return;
    [layers[index], layers[target]] = [layers[target], layers[index]];
    setLayers(layers);
  }

  function remove() {
    if (!selected) return;
    setLayers(doc.layers.filter((layer) => layer.id !== selected.id));
    setSelectedId(null);
  }

  function applyTemplate(template: DesignDocument) {
    commit({ doc: { ...latest.current.doc, background: template.background, layers: template.layers } });
    setSelectedId(null);
  }

  async function exportImage(format: ExportFormat) {
    if (!drawing.current || !scale) return;
    setBusy(true);
    setNotice(undefined);
    try {
      const blob = await exportCanvas(drawing.current, format, doc, scale);
      const target = await startExport(id, format);
      if (target.error) return setNotice({ text: target.error, error: true });
      const bucket = createClient().storage.from(target.bucket);
      const { error } = await bucket.upload(target.path, blob, { contentType: exportMime(format) });
      if (error) return setNotice({ text: "No se pudo subir la exportación.", error: true });
      if (target.assetId && target.fileName) {
        const result = await finishExport({ designId: id, assetId: target.assetId, fileName: target.fileName, format, size: blob.size });
        if (result.error) {
          await bucket.remove([target.path]);
          return setNotice({ text: result.error, error: true });
        }
        return setNotice({ text: `Exportado a la Biblioteca (${format.toUpperCase()}).` });
      }
      setNotice({ text: `Exportado (${format.toUpperCase()}) a los archivos del diseño.` });
    } catch {
      setNotice({ text: "No se pudo exportar el lienzo.", error: true });
    } finally {
      setBusy(false);
    }
  }

  function downloadJson() {
    try {
      const clean = sanitizeDocument(doc);
      download(new Blob([JSON.stringify(clean, null, 2)], { type: "application/json" }), `${fileBase(title)}.json`);
    } catch {
      setNotice({ text: "El documento no se puede descargar: supera 5 MB o no es válido.", error: true });
    }
  }

  const editable = !readOnly && status !== "conflict";
  const text = selected?.type === "text" ? selected : null;
  const shape = selected?.type === "shape" ? selected : null;

  return (
    <div className="grid min-w-0 gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-3">
          {readOnly
            ? <h1 className="min-w-0 truncate text-2xl font-semibold">{title}</h1>
            : <Input aria-label="Título del diseño" className="max-w-md font-semibold" value={title} maxLength={DESIGN_TITLE_MAX}
                onChange={(event) => commit({ title: event.target.value })} />}
          <span role="status" className="text-sm text-muted-foreground">
            {readOnly ? "Solo lectura" : !title.trim() ? "Escribe un título para guardar" : statusText[status]}
          </span>
        </div>
        <div className="flex flex-wrap gap-2">
          {!readOnly && (
            <>
              <Button variant="secondary" size="sm" disabled={busy} onClick={() => void exportImage("png")}>
                <Download size={14} aria-hidden="true" /> Exportar PNG
              </Button>
              <Button variant="secondary" size="sm" disabled={busy} onClick={() => void exportImage("jpg")}>
                <Download size={14} aria-hidden="true" /> Exportar JPG
              </Button>
            </>
          )}
          <Button variant="secondary" size="sm" onClick={downloadJson}><FileJson size={14} aria-hidden="true" /> Descargar JSON</Button>
        </div>
      </div>

      {status === "conflict" && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-destructive/25 bg-card p-4">
          <p className="flex items-center gap-2 text-sm font-medium text-destructive">
            <AlertCircle size={18} aria-hidden="true" />
            Otra pestaña o persona guardó este diseño antes. Tus cambios de aquí no se guardaron.
          </p>
          <Button variant="secondary" size="sm" onClick={() => window.location.reload()}>
            <RotateCw size={14} aria-hidden="true" /> Recargar
          </Button>
        </div>
      )}
      {status === "too_large" && (
        <p role="alert" className="rounded-card border border-destructive/25 bg-card p-4 text-sm font-medium text-destructive">
          El diseño supera 5 MB y no se guardó. Quita capas o imágenes incrustadas.
        </p>
      )}
      {notice && <p role={notice.error ? "alert" : "status"} className={notice.error ? "text-sm text-destructive" : "text-sm"}>{notice.text}</p>}

      {editable && (
        <DesignPrompt getDocument={() => latest.current.doc} onApply={(next) => { commit({ doc: next }); setSelectedId(null); }} />
      )}

      <div className="grid min-w-0 gap-4 lg:grid-cols-[15rem_minmax(0,1fr)_15rem]">
        <aside aria-label="Herramientas" className="grid content-start gap-3">
          {editable && (
            <>
              <div className="grid gap-2">
                <Button variant="secondary" size="sm" onClick={addText}><Type size={14} aria-hidden="true" /> Añadir texto</Button>
                <Button variant="secondary" size="sm" onClick={() => addShape("rect")}><Square size={14} aria-hidden="true" /> Rectángulo</Button>
                <Button variant="secondary" size="sm" onClick={() => addShape("ellipse")}><Circle size={14} aria-hidden="true" /> Elipse</Button>
                <Button variant="secondary" size="sm" onClick={() => addShape("line")}><Minus size={14} aria-hidden="true" /> Línea</Button>
                <Button variant="secondary" size="sm" disabled={busy} onClick={() => fileInput.current?.click()}>
                  <ImagePlus size={14} aria-hidden="true" /> Subir imagen
                </Button>
                <input ref={fileInput} type="file" accept="image/png,image/jpeg" className="hidden" onChange={(event) => void upload(event)} />
                <ImportDialog source="library" disabled={busy} onPick={(item) => void pickImport(item)} />
                <ImportDialog source="generated" disabled={busy} onPick={(item) => void pickImport(item)} />
              </div>
              {manage && (
                <div className="grid gap-2">
                  <SaveTemplateDialog designId={id} getDocument={() => latest.current.doc} />
                  <ApplyTemplateDialog onApply={applyTemplate} />
                </div>
              )}
              <ColorField label="Fondo" value={doc.background} onChange={(background) => commit({ doc: { ...latest.current.doc, background } })} />
            </>
          )}
          {readOnly && <p className="text-sm text-muted-foreground">Puedes ver este diseño y descargar su JSON, pero no editarlo.</p>}
        </aside>

        <div ref={box} className="canvas-boundary flex min-w-0 justify-center overflow-hidden rounded-card border border-border bg-muted p-3">
          {scale > 0 && (
            <Stage width={doc.width * scale} height={doc.height * scale} scaleX={scale} scaleY={scale} listening={editable}
              onMouseDown={(event) => { if (event.target === event.target.getStage() || event.target.name() === "background") setSelectedId(null); }}
              onTouchStart={(event) => { if (event.target === event.target.getStage() || event.target.name() === "background") setSelectedId(null); }}>
              <KonvaLayer ref={drawing}>
                <Rect name="background" width={doc.width} height={doc.height} fill={doc.background} />
                {doc.layers.map((layer) => (
                  <LayerNode key={layer.id} layer={layer} image={images.get(imageKey(layer))} editable={editable}
                    onSelect={() => setSelectedId(layer.id)} onChange={(patch) => patchLayer(layer.id, patch)} />
                ))}
              </KonvaLayer>
              <KonvaLayer>
                {editable && <Transformer ref={transformer} rotateEnabled keepRatio={false} ignoreStroke
                  boundBoxFunc={(oldBox, newBox) => (Math.abs(newBox.width) < 4 || Math.abs(newBox.height) < 4 ? oldBox : newBox)} />}
              </KonvaLayer>
            </Stage>
          )}
        </div>

        <aside aria-label="Capas" className="grid content-start gap-3">
          <h2 className="font-semibold">Capas</h2>
          {doc.layers.length === 0 && <p className="text-sm text-muted-foreground">Aún no hay capas.</p>}
          <ol className="grid gap-1">
            {[...doc.layers].reverse().map((layer) => (
              <li key={layer.id}>
                <button type="button" aria-pressed={layer.id === selectedId} disabled={!editable}
                  className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-control border border-border px-2 py-1 text-left text-sm aria-pressed:border-primary aria-pressed:bg-primary/10"
                  onClick={() => setSelectedId(layer.id)}>
                  <span className="truncate">{layerLabel(layer)}</span>
                  {layer.locked && <Lock size={12} aria-label="Bloqueada" />}
                </button>
              </li>
            ))}
          </ol>

          {editable && selected && (
            <div className="grid gap-3 border-t border-border pt-3">
              <div className="flex flex-wrap gap-1">
                <Button variant="secondary" size="sm" aria-label="Subir capa" onClick={() => move(1)}><ArrowUp size={14} aria-hidden="true" /></Button>
                <Button variant="secondary" size="sm" aria-label="Bajar capa" onClick={() => move(-1)}><ArrowDown size={14} aria-hidden="true" /></Button>
                <Button variant="secondary" size="sm" onClick={() => patchLayer(selected.id, { locked: !selected.locked || undefined })}>
                  {selected.locked ? <Unlock size={14} aria-hidden="true" /> : <Lock size={14} aria-hidden="true" />}
                  {selected.locked ? "Desbloquear" : "Bloquear"}
                </Button>
                <Button variant="destructive" size="sm" onClick={remove}><Trash2 size={14} aria-hidden="true" /> Borrar</Button>
              </div>
              {text && <TextFields layer={text} onChange={(patch) => patchLayer(text.id, patch)} />}
              {shape && (
                <>
                  {shape.shape !== "line" && <ColorField label="Relleno" value={shape.fill} onChange={(fill) => patchLayer(shape.id, { fill })} />}
                  <ColorField label={shape.shape === "line" ? "Color" : "Borde"} value={shape.stroke} onChange={(stroke) => patchLayer(shape.id, { stroke })} />
                  <label className="grid gap-1 text-sm font-medium">
                    Grosor del {shape.shape === "line" ? "trazo" : "borde"}
                    <Input type="number" min={0} max={100} value={shape.strokeWidth}
                      onChange={(event) => patchLayer(shape.id, { strokeWidth: Math.min(100, Math.max(0, Number(event.target.value) || 0)) })} />
                  </label>
                </>
              )}
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}

function TextFields({ layer, onChange }: { layer: TextLayer; onChange: (patch: Partial<TextLayer>) => void }) {
  return (
    <>
      <label className="grid gap-1 text-sm font-medium">
        Texto
        <Textarea rows={3} maxLength={5000} value={layer.text} onChange={(event) => onChange({ text: event.target.value })} />
      </label>
      <label className="grid gap-1 text-sm font-medium">
        Fuente
        <Select value={layer.fontFamily} onChange={(event) => onChange({ fontFamily: event.target.value as TextLayer["fontFamily"] })}>
          {FONTS.map((font) => <option key={font} value={font}>{font}</option>)}
        </Select>
      </label>
      <div className="grid grid-cols-2 gap-2">
        <label className="grid gap-1 text-sm font-medium">
          Tamaño
          <Input type="number" min={1} max={1000} value={layer.fontSize}
            onChange={(event) => onChange({ fontSize: Math.min(1000, Math.max(1, Number(event.target.value) || 1)) })} />
        </label>
        <label className="grid gap-1 text-sm font-medium">
          Peso
          <Select value={layer.fontWeight} onChange={(event) => onChange({ fontWeight: event.target.value === "bold" ? "bold" : "normal" })}>
            <option value="normal">Normal</option>
            <option value="bold">Negrita</option>
          </Select>
        </label>
      </div>
      <label className="grid gap-1 text-sm font-medium">
        Alineación
        <Select value={layer.align} onChange={(event) => onChange({ align: event.target.value as TextLayer["align"] })}>
          <option value="left">Izquierda</option>
          <option value="center">Centro</option>
          <option value="right">Derecha</option>
        </Select>
      </label>
      <ColorField label="Color del texto" value={layer.fill} onChange={(fill) => onChange({ fill })} />
    </>
  );
}
