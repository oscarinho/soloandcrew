import Link from "next/link";
import { cn } from "@/lib/cn";

export type FilterPill = { key: string; label: string; href: string; active: boolean };

// Filtros por URL (componente de servidor): enlaces en una tira .filter-strip;
// el activo lleva aria-current="page". Sin estado de cliente.
export function FilterPills({ label, items, className }: { label: string; items: readonly FilterPill[]; className?: string }) {
  return (
    <nav aria-label={label} className={cn("filter-strip w-fit", className)}>
      {items.map((item) => (
        <Link key={item.key} href={item.href} aria-current={item.active ? "page" : undefined}>
          {item.label}
        </Link>
      ))}
    </nav>
  );
}
