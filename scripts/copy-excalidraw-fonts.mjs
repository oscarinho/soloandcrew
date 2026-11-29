// W1: copia las fuentes de Excalidraw a public/excalidraw/fonts para servirlas
// desde el propio sitio (sin CDN). Corre solo antes de `dev` y `build`.
import { cpSync, existsSync, rmSync } from "node:fs";

const source = "node_modules/@excalidraw/excalidraw/dist/prod/fonts";
const target = "public/excalidraw/fonts";
if (!existsSync(source)) {
  console.error(`No existe ${source}. Ejecuta npm install.`);
  process.exit(1);
}
rmSync(target, { recursive: true, force: true });
cpSync(source, target, { recursive: true });
