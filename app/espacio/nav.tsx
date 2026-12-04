"use client";

import {
  BookOpen, CalendarDays, ClipboardCheck, FileText, Files, Fingerprint, Image, LayoutDashboard, ListTodo, Palette, Pencil,
  Settings, Shapes, Sparkles, Sun, Users,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/cn";
import { activeSectionHref, APPROVALS_HREF, MENU_SECTIONS, TOOLS_HREF, TOOL_SECTIONS, pendingBadgeLabel, pendingLinkLabel, type NavSection } from "@/lib/nav";

export const navIcons = {
  "/espacio": Sun,
  "/espacio/personas": Users,
  "/espacio/tareas": ListTodo,
  "/espacio/calendario": CalendarDays,
  "/espacio/tableros": LayoutDashboard,
  "/espacio/contenido": FileText,
  "/espacio/editor": Shapes,
  "/espacio/pizarra": Pencil,
  "/espacio/generacion": Sparkles,
  "/espacio/biblioteca": Image,
  "/espacio/documentos": Files,
  "/espacio/paginas": BookOpen,
  "/espacio/marca": Palette,
  "/espacio/identidad": Fingerprint,
  "/aprobaciones": ClipboardCheck,
  "/espacio/ajustes": Settings,
} as const;

type NavProps = { pendingApprovals?: number };

export function EspacioNav(props: NavProps) {
  const pathname = usePathname();
  return <NavList {...props} active={activeSectionHref(pathname)} />;
}

// Misma navegación sin leer la URL (sin sección activa): sirve en el esqueleto
// del layout, que se prerenderiza antes de conocer la ruta.
export function EspacioNavStatic() {
  return <NavList active={null} />;
}

function NavList({ pendingApprovals = 0, active }: NavProps & { active: string | null }) {
  function renderSection(section: NavSection) {
    const Icon = navIcons[section.href as keyof typeof navIcons] ?? FileText;
    const isActive = section.href === active;
    const pending = section.href === APPROVALS_HREF ? pendingApprovals : 0;
    const badge = pendingBadgeLabel(pending);
    const body = (
      <>
        <Icon size={18} strokeWidth={1.7} aria-hidden="true" className="shrink-0" />
        <span className="min-w-0 flex-1">{section.label}</span>
        {!section.ready && <Badge variant="soon">Pronto</Badge>}
        {badge && <Badge variant="primary" aria-hidden="true">{badge}</Badge>}
      </>
    );
    const classes = "flex min-h-11 items-center gap-3 rounded-control px-3 py-2 text-sm";
    return (
      <li key={section.href}>
        {section.ready ? (
          <Link
            href={section.href}
            aria-current={isActive ? "page" : undefined}
            aria-label={badge ? pendingLinkLabel(section.label, pending) : undefined}
            className={cn(classes, isActive
              ? "bg-sidebar-accent font-semibold text-sidebar-primary"
              : "font-medium text-sidebar-foreground hover:bg-sidebar-hover")}
          >
            {body}
          </Link>
        ) : (
          <span className={cn(classes, "text-sidebar-muted")}>{body}</span>
        )}
      </li>
    );
  }

  const tool = TOOL_SECTIONS.find((section) => section.href === active);

  return (
    <nav aria-label="Secciones del espacio" className="grid gap-3">
      <ul className="grid gap-1">{MENU_SECTIONS.map(renderSection)}</ul>
      {tool && (
        <ul className="grid gap-1 border-t border-sidebar-border pt-3">
          {renderSection(tool)}
          <li><Link href={TOOLS_HREF} className="flex min-h-11 items-center rounded-control px-3 text-sm text-sidebar-foreground hover:bg-sidebar-hover">Más herramientas</Link></li>
        </ul>
      )}
    </nav>
  );
}
