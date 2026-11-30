"use client";

import {
  BookOpen, CalendarDays, ClipboardCheck, FileText, Files, Fingerprint, Image, LayoutDashboard, ListTodo, Palette, Pencil,
  Settings, Shapes, Sparkles, Sun, Users,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/cn";
import { activeSectionHref, NAV_SECTIONS } from "@/lib/nav";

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

export function EspacioNav({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  const active = activeSectionHref(pathname);

  return (
    <nav aria-label="Secciones del espacio">
      <ul className="grid gap-1">
        {NAV_SECTIONS.map((section) => {
          const Icon = icons[section.href as keyof typeof icons] ?? FileText;
          const isActive = section.href === active;
          const body = (
            <>
              <Icon size={18} strokeWidth={1.7} aria-hidden="true" className="shrink-0" />
              <span className="min-w-0 flex-1">{section.label}</span>
              {!section.ready && <Badge variant="soon">Pronto</Badge>}
            </>
          );
          const classes = "flex min-h-10 items-center gap-3 rounded-control px-3 py-2 text-sm";
          return (
            <li key={section.href}>
              {section.ready ? (
                <Link
                  href={section.href}
                  onClick={onNavigate}
                  aria-current={isActive ? "page" : undefined}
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
        })}
      </ul>
    </nav>
  );
}
