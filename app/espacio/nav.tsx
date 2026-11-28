"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { activeSectionHref, NAV_SECTIONS } from "@/lib/nav";

const nav = {
  display: "flex",
  flexWrap: "wrap" as const,
  gap: "1rem",
  padding: "0.75rem 2rem",
  borderBottom: "1px solid #eee",
  fontFamily: "system-ui, sans-serif",
};

// Navegación del espacio. Marca la sección activa; las que no están listas
// se muestran como texto con «Pronto», sin enlace.
export function EspacioNav() {
  const pathname = usePathname();
  const active = activeSectionHref(pathname);

  return (
    <nav aria-label="Secciones" style={nav}>
      {NAV_SECTIONS.map((s) => {
        if (!s.ready) {
          return (
            <span key={s.href} style={{ color: "#999" }}>
              {s.label} <small>(Pronto)</small>
            </span>
          );
        }
        const isActive = s.href === active;
        return (
          <Link
            key={s.href}
            href={s.href}
            aria-current={isActive ? "page" : undefined}
            style={{ fontWeight: isActive ? 700 : 400, textDecoration: isActive ? "underline" : "none" }}
          >
            {s.label}
          </Link>
        );
      })}
    </nav>
  );
}
