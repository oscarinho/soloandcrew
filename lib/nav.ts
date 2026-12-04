import { moduleLink as biblioteca } from "@/lib/modules/biblioteca";
import { moduleLink as documentos } from "@/lib/modules/documentos";
import { moduleLink as editor } from "@/lib/modules/editor";
import { moduleLink as generacion } from "@/lib/modules/generacion";
import { moduleLink as identidad } from "@/lib/modules/identidad";
import { moduleLink as pizarra } from "@/lib/modules/pizarra";
import { moduleLink as tableros } from "@/lib/modules/tableros";

export type NavSection = { href: string; label: string; ready: boolean; mobileTab?: boolean };

const fromModule = ({ href, label }: { href: string; label: string }): NavSection => ({ href, label, ready: true });

export const APPROVALS_HREF = "/aprobaciones";
export const TOOLS_HREF = "/espacio/ajustes/herramientas";

export const MENU_SECTIONS: readonly NavSection[] = [
  { href: "/espacio", label: "Hoy", ready: true, mobileTab: true },
  { href: APPROVALS_HREF, label: "Aprobaciones", ready: true, mobileTab: true },
  { href: "/espacio/tareas", label: "Tareas", ready: true, mobileTab: true },
  { href: "/espacio/personas", label: "Personas", ready: true, mobileTab: true },
  { href: "/espacio/contenido", label: "Contenido", ready: true, mobileTab: true },
];

export const TOOL_SECTIONS: readonly (NavSection & { description: string })[] = [
  { ...fromModule({ href: "/espacio/calendario", label: "Calendario" }), description: "Consulta las fechas de tareas y piezas de contenido." },
  { ...fromModule(tableros), description: "Organiza tus proyectos en columnas y tarjetas." },
  { ...fromModule(editor), description: "Diseña composiciones en un lienzo." },
  { ...fromModule(pizarra), description: "Esboza ideas y relaciones en un espacio libre." },
  { ...fromModule(generacion), description: "Consulta las opciones de generación de texto e imágenes." },
  { ...fromModule(biblioteca), description: "Encuentra los archivos y recursos de tu espacio." },
  { ...fromModule(documentos), description: "Escribe y organiza documentos de trabajo." },
  { ...fromModule({ href: "/espacio/paginas", label: "Páginas" }), description: "Crea y administra las páginas de tu espacio." },
  { ...fromModule({ href: "/espacio/marca", label: "Marca" }), description: "Consulta los perfiles y las versiones de tu marca." },
  { ...fromModule(identidad), description: "Gestiona tus recursos de identidad y su consentimiento." },
];

export const NAV_SECTIONS: readonly NavSection[] = [
  ...MENU_SECTIONS,
  ...TOOL_SECTIONS,
  { href: "/espacio/ajustes", label: "Ajustes", ready: true },
];

// Sección activa: coincidencia exacta o prefijo de ruta; gana la más larga
// (así /espacio/ajustes no marca también «Hoy»).
export function activeSectionHref(pathname: string, sections: readonly NavSection[] = NAV_SECTIONS): string | null {
  let best: string | null = null;
  for (const { href } of sections) {
    if (pathname === href || pathname.startsWith(`${href}/`)) {
      if (!best || href.length > best.length) best = href;
    }
  }
  return best;
}

// Contador de pendientes: solo un entero positivo; cualquier otro valor (error, null) no pinta badge.
export function pendingCount(count: number | null | undefined): number {
  return typeof count === "number" && Number.isInteger(count) && count > 0 ? count : 0;
}

// Nombre accesible del enlace con contador: «Aprobaciones, 3 pendientes».
export function pendingLinkLabel(label: string, count: number): string {
  const n = pendingCount(count);
  if (!n) return label;
  return `${label}, ${n} ${n === 1 ? "pendiente" : "pendientes"}`;
}

export function pendingBadgeLabel(count: number): string | null {
  const n = pendingCount(count);
  return n > 9 ? "9+" : n ? String(n) : null;
}
