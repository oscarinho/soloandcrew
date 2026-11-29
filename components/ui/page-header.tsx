import type { ReactNode } from "react";

export function PageHeader({ title, description, actions }: { title: string; description?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="mb-7 flex flex-wrap items-end justify-between gap-4 border-b border-border pb-5 sm:mb-8">
      <div className="min-w-0">
        <h1 className="font-serif text-4xl leading-tight font-semibold tracking-tight sm:text-[2.75rem]">{title}</h1>
        {description && <div className="mt-1 text-sm text-muted-foreground sm:text-base">{description}</div>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}
