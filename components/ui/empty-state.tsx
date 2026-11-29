import { Inbox, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

export function EmptyState({ title, description, icon: Icon = Inbox, action, compact = false }: {
  title: string;
  description?: string;
  icon?: LucideIcon;
  action?: ReactNode;
  compact?: boolean;
}) {
  return (
    <div className={cn("grid justify-items-center gap-2 text-center", compact ? "px-2 py-5" : "px-4 py-10")}>
      <span className="grid size-10 place-items-center rounded-full bg-muted text-muted-foreground">
        <Icon size={19} aria-hidden="true" />
      </span>
      <p className={cn("font-serif font-semibold text-foreground", compact ? "text-base" : "text-xl")}>{title}</p>
      {description && <p className="max-w-sm text-sm text-muted-foreground">{description}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}
