import { moduleLink as biblioteca } from "@/lib/modules/biblioteca";
import { moduleLink as documentos } from "@/lib/modules/documentos";
import { moduleLink as editor } from "@/lib/modules/editor";
import { moduleLink as generacion } from "@/lib/modules/generacion";
import { moduleLink as identidad } from "@/lib/modules/identidad";
import { moduleLink as pizarra } from "@/lib/modules/pizarra";
import { moduleLink as tableros } from "@/lib/modules/tableros";

// Secciones del espacio. Lista única: la usa app/espacio/nav.tsx.
// Los módulos con lib/modules/<nombre>.ts toman su ruta y nombre de moduleLink.
// Una sección futura puede ir con ready: false (texto con «Pronto», sin enlace).
export type NavSection = { href: string; label: string; ready: boolean; group: "principal" | "mas" | "pie" };

const fromModule = ({ href, label }: { href: string; label: string }): NavSection => ({ href, label, ready: true, group: "mas" });

export const NAV_SECTIONS: readonly NavSection[] = [
  { href: "/espacio", label: "Hoy", ready: true, group: "principal" },
  { href: "/espacio/contenido", label: "Contenido", ready: true, group: "principal" },
  { href: "/espacio/personas", label: "Personas", ready: true, group: "principal" },
  { href: "/espacio/tareas", label: "Tareas", ready: true, group: "principal" },
  { href: "/espacio/calendario", label: "Calendario", ready: true, group: "principal" },
  { href: "/aprobaciones", label: "Aprobaciones", ready: true, group: "principal" },
  fromModule(tableros),
  fromModule(editor),
  fromModule(pizarra),
  fromModule(generacion),
  fromModule(biblioteca),
  fromModule(documentos),
  { href: "/espacio/paginas", label: "Páginas", ready: true, group: "mas" },
  { href: "/espacio/marca", label: "Marca", ready: true, group: "mas" },
  fromModule(identidad),
  { href: "/espacio/ajustes", label: "Ajustes", ready: true, group: "pie" },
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

export const APPROVALS_HREF = "/aprobaciones";

// Secciones de un grupo, en el orden de NAV_SECTIONS.
export function sectionsInGroup(group: NavSection["group"], sections: readonly NavSection[] = NAV_SECTIONS): NavSection[] {
  return sections.filter((section) => section.group === group);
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
