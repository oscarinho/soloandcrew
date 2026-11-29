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
export type NavSection = { href: string; label: string; ready: boolean };

const fromModule = ({ href, label }: { href: string; label: string }): NavSection => ({ href, label, ready: true });

export const NAV_SECTIONS: readonly NavSection[] = [
  { href: "/espacio", label: "Hoy", ready: true },
  { href: "/espacio/personas", label: "Personas", ready: true },
  { href: "/espacio/tareas", label: "Tareas", ready: true },
  { href: "/espacio/calendario", label: "Calendario", ready: true },
  fromModule(tableros),
  { href: "/espacio/contenido", label: "Contenido", ready: true },
  fromModule(editor),
  fromModule(pizarra),
  fromModule(generacion),
  fromModule(biblioteca),
  fromModule(documentos),
  { href: "/espacio/paginas", label: "Páginas", ready: true },
  { href: "/espacio/marca", label: "Marca", ready: true },
  fromModule(identidad),
  { href: "/aprobaciones", label: "Aprobaciones", ready: true },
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
