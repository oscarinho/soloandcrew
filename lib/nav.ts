// Secciones del espacio. Lista única: la usa app/espacio/nav.tsx.
// Las que aún no existen van con ready: false (texto con «Pronto», sin enlace).
// Cada tarjeta que construye una sección cambia su ready a true.
export type NavSection = { href: string; label: string; ready: boolean };

export const NAV_SECTIONS: readonly NavSection[] = [
  { href: "/espacio", label: "Hoy", ready: true },
  { href: "/espacio/personas", label: "Personas", ready: true },
  { href: "/espacio/tareas", label: "Tareas", ready: true },
  { href: "/espacio/calendario", label: "Calendario", ready: true },
  { href: "/espacio/contenido", label: "Contenido", ready: true },
  { href: "/espacio/marca", label: "Marca", ready: true },
  { href: "/espacio/paginas", label: "Páginas", ready: true },
  { href: "/espacio/pizarra", label: "Pizarra", ready: true },
  { href: "/espacio/editor", label: "Editor", ready: true },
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
