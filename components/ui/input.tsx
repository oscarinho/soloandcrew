import type { ComponentProps } from "react";
import { cn } from "@/lib/cn";

const field = "min-h-10 min-w-0 w-full rounded-control border border-border bg-card px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground disabled:opacity-60";

export function Input({ className, ...props }: ComponentProps<"input">) {
  return <input data-ui className={cn(field, className)} {...props} />;
}

export function Textarea({ className, ...props }: ComponentProps<"textarea">) {
  return <textarea data-ui className={cn(field, "resize-y", className)} {...props} />;
}

export function Select({ className, ...props }: ComponentProps<"select">) {
  return <select data-ui className={cn(field, "pr-7", className)} {...props} />;
}
