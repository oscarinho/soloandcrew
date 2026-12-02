import { moduleLink as biblioteca } from "@/lib/modules/biblioteca";
import { moduleLink as documentos } from "@/lib/modules/documentos";
import { moduleLink as editor } from "@/lib/modules/editor";
import { moduleLink as generacion } from "@/lib/modules/generacion";
import { moduleLink as identidad } from "@/lib/modules/identidad";
import { moduleLink as pizarra } from "@/lib/modules/pizarra";
import { moduleLink as tableros } from "@/lib/modules/tableros";

export type NavGroupId = "principal" | "trabajo" | "crear" | "conocimiento" | "marca" | "pie";
export type NavSection = { href: string; label: string; ready: boolean; group: NavGroupId; mobileTab?: boolean };

type NavGroup = { id: NavGroupId; title?: string; sections: readonly NavSection[] };

const fromModule = ({ href, label }: { href: string; label: string }, group: NavGroupId): NavSection =>
  ({ href, label, ready: true, group });

export const APPROVALS_HREF = "/aprobaciones";

export const NAV_GROUPS: readonly NavGroup[] = [
  { id: "principal", sections: [
    { href: "/espacio", label: "Hoy", ready: true, group: "principal", mobileTab: true },
    { href: APPROVALS_HREF, label: "Aprobaciones", ready: true, group: "principal" },
  ] },
  { id: "trabajo", title: "Trabajo", sections: [
    { href: "/espacio/tareas", label: "Tareas", ready: true, group: "trabajo", mobileTab: true },
    { href: "/espacio/calendario", label: "Calendario", ready: true, group: "trabajo", mobileTab: true },
    fromModule(tableros, "trabajo"),
    { href: "/espacio/personas", label: "Personas", ready: true, group: "trabajo" },
  ] },
  { id: "crear", title: "Crear", sections: [
    { href: "/espacio/contenido", label: "Contenido", ready: true, group: "crear", mobileTab: true },
    fromModule(editor, "crear"),
    fromModule(pizarra, "crear"),
    fromModule(generacion, "crear"),
    fromModule(biblioteca, "crear"),
  ] },
  { id: "conocimiento", title: "Conocimiento", sections: [
    fromModule(documentos, "conocimiento"),
    { href: "/espacio/paginas", label: "Páginas", ready: true, group: "conocimiento" },
  ] },
  { id: "marca", title: "Marca", sections: [
    { href: "/espacio/marca", label: "Marca", ready: true, group: "marca" },
    fromModule(identidad, "marca"),
  ] },
  { id: "pie", sections: [
    { href: "/espacio/ajustes", label: "Ajustes", ready: true, group: "pie" },
  ] },
];

export const NAV_SECTIONS: readonly NavSection[] = NAV_GROUPS.flatMap(({ sections }) => sections);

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

export function pendingBadgeLabel(count: number): string | null {
  const n = pendingCount(count);
  return n > 9 ? "9+" : n ? String(n) : null;
}
