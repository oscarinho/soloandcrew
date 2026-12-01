"use client";

import {
  BookOpen, CalendarDays, ClipboardCheck, FileText, Files, Fingerprint, Image, LayoutDashboard, ListTodo, Palette, Pencil,
  Settings, Shapes, Sparkles, Sun, Users,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/cn";
import { activeSectionHref, APPROVALS_HREF, pendingCount, pendingLinkLabel, sectionsInGroup, type NavSection } from "@/lib/nav";

const icons = {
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

type NavProps = { onNavigate?: () => void; pendingApprovals?: number };

export function EspacioNav(props: NavProps) {
  const pathname = usePathname();
  return <NavList {...props} pathname={pathname} active={activeSectionHref(pathname)} />;
}

// Misma navegación sin leer la URL (sin sección activa): sirve en el esqueleto
// del layout, que se prerenderiza antes de conocer la ruta.
export function EspacioNavStatic() {
  return <NavList pathname={null} active={null} />;
}

function NavList({ onNavigate, pendingApprovals = 0, pathname, active }: NavProps & { pathname: string | null; active: string | null }) {

  function renderSection(section: NavSection) {
    const Icon = icons[section.href as keyof typeof icons] ?? FileText;
    const isActive = section.href === active;
    const pending = section.href === APPROVALS_HREF ? pendingCount(pendingApprovals) : 0;
    const body = (
      <>
        <Icon size={18} strokeWidth={1.7} aria-hidden="true" className="shrink-0" />
        <span className="min-w-0 flex-1">{section.label}</span>
        {!section.ready && <Badge variant="soon">Pronto</Badge>}
        {pending > 0 && <Badge variant="primary" aria-hidden="true">{pending}</Badge>}
      </>
    );
    const classes = "flex min-h-11 items-center gap-3 rounded-control px-3 py-2 text-sm";
    return (
      <li key={section.href}>
        {section.ready ? (
          <Link
            href={section.href}
            onClick={onNavigate}
            aria-current={isActive ? "page" : undefined}
            aria-label={pending > 0 ? pendingLinkLabel(section.label, pending) : undefined}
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

  const extraSections = sectionsInGroup("mas");

  return (
    <nav aria-label="Secciones del espacio">
      <ul className="grid gap-1">
        {sectionsInGroup("principal").map(renderSection)}
        <li>
          <details key={pathname ?? "static"} open={extraSections.some((section) => section.href === active)}>
            <summary className="min-h-10 cursor-pointer rounded-control px-3 py-2.5 text-sm font-medium hover:bg-sidebar-hover">
              Más
            </summary>
            <ul className="grid max-h-[max(5rem,calc(100dvh-26rem))] gap-1 overflow-y-auto pl-3">
              {extraSections.map(renderSection)}
            </ul>
          </details>
        </li>
        {sectionsInGroup("pie").map(renderSection)}
      </ul>
    </nav>
  );
}
