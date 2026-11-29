// W1: escena de Excalidraw tal como se guarda en whiteboard.scene.
// Solo se conservan los elementos, los archivos pegados y tres preferencias
// del lienzo; el resto de appState (colaboradores, selección, zoom…) es efímero.

export const SCENE_MAX_BYTES = 5 * 1024 * 1024;
// Los elementos borrados se guardan un día por si otra pestaña los reconcilia.
export const DELETED_TTL_MS = 24 * 60 * 60 * 1000;

type JsonObject = { [key: string]: unknown };
export type SceneAppState = { viewBackgroundColor?: string; gridSize?: number; theme?: "light" | "dark" };
export type Scene = { elements: JsonObject[]; appState: SceneAppState; files: JsonObject };

export class SceneError extends Error {
  constructor(readonly reason: "invalid" | "too_large") {
    super(reason === "too_large" ? "La pizarra es demasiado grande" : "La escena no es válida");
    this.name = "SceneError";
  }
}

export function emptyScene(): Scene {
  return { elements: [], appState: {}, files: {} };
}

function isObject(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function sceneBytes(value: unknown): number {
  return new TextEncoder().encode(JSON.stringify(value)).length;
}

function cleanAppState(raw: unknown): SceneAppState {
  const appState: SceneAppState = {};
  if (!isObject(raw)) return appState;
  const { viewBackgroundColor, gridSize, theme } = raw;
  if (typeof viewBackgroundColor === "string" && viewBackgroundColor.length <= 64) appState.viewBackgroundColor = viewBackgroundColor;
  if (typeof gridSize === "number" && Number.isFinite(gridSize) && gridSize > 0 && gridSize <= 1000) appState.gridSize = gridSize;
  if (theme === "light" || theme === "dark") appState.theme = theme;
  return appState;
}

function keepElement(element: JsonObject, now: number): boolean {
  if (element.isDeleted !== true) return true;
  return typeof element.updated === "number" && now - element.updated < DELETED_TTL_MS;
}

// Acepta el objeto o su JSON. Lanza SceneError("invalid") si no tiene la forma
// esperada y SceneError("too_large") si el resultado supera 5 MB.
export function sanitizeScene(raw: unknown, now: number = Date.now()): Scene {
  let value = raw;
  if (typeof raw === "string") {
    // Un JSON de más del doble del límite no se analiza: no puede quedar por debajo.
    if (raw.length > SCENE_MAX_BYTES * 2) throw new SceneError("too_large");
    try {
      value = JSON.parse(raw);
    } catch {
      throw new SceneError("invalid");
    }
  }
  if (!isObject(value) || !Array.isArray(value.elements) || !value.elements.every(isObject)) throw new SceneError("invalid");
  if (value.files !== undefined && value.files !== null && !isObject(value.files)) throw new SceneError("invalid");

  const scene: Scene = {
    elements: value.elements.filter((element) => keepElement(element, now)),
    appState: cleanAppState(value.appState),
    files: isObject(value.files) ? value.files : {},
  };
  if (sceneBytes(scene) > SCENE_MAX_BYTES) throw new SceneError("too_large");
  return scene;
}
