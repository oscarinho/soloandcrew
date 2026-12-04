"use client";

import { FileText } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/cn";
import { activeSectionHref, APPROVALS_HREF, MENU_SECTIONS, pendingBadgeLabel, pendingLinkLabel } from "@/lib/nav";
import { navIcons } from "./nav";

export function EspacioTabs({ pendingApprovals = 0 }: { pendingApprovals?: number }) {
  return <TabBar active={activeSectionHref(usePathname())} pendingApprovals={pendingApprovals} />;
}

export function EspacioTabsStatic() {
  return <TabBar active={null} pendingApprovals={0} />;
}

function TabBar({ active, pendingApprovals }: { active: string | null; pendingApprovals: number }) {
  return (
    <nav aria-label="Navegación rápida"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-sidebar-border bg-sidebar pb-[env(safe-area-inset-bottom)] text-sidebar-foreground md:hidden">
      <ul className="grid grid-cols-5 py-1.5">
        {MENU_SECTIONS.map(({ href, label }) => {
          const Icon = navIcons[href as keyof typeof navIcons] ?? FileText;
          const count = href === APPROVALS_HREF ? pendingApprovals : 0;
          const badge = pendingBadgeLabel(count);
          const current = active === href;
          return (
            <li key={href} className="min-w-0">
              <Link href={href} aria-current={current ? "page" : undefined} aria-label={badge ? pendingLinkLabel(label, count) : undefined}
                className={cn(
                  "relative flex min-h-11 min-w-11 flex-col items-center justify-center gap-0.5 rounded-control text-[0.625rem] leading-tight font-medium",
                  current ? "bg-sidebar-accent font-semibold text-sidebar-primary" : "text-sidebar-foreground hover:bg-sidebar-hover",
                )}>
                <Icon size={19} strokeWidth={1.7} aria-hidden="true" />
                {label}
                {badge && <Badge variant="primary" aria-hidden="true" className="absolute top-0.5 right-0.5 px-1 py-0 text-[0.625rem] leading-tight">{badge}</Badge>}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
