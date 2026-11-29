import type { ComponentProps } from "react";
import { cn } from "@/lib/cn";

const variants = {
  muted: "bg-muted text-muted-foreground",
  soon: "bg-[#f5e6dc] text-[#76452e]",
  primary: "bg-primary/10 text-primary",
  alert: "bg-[#fae8e2] text-[#9b3425]",
};

export function Badge({ variant = "muted", className, ...props }: ComponentProps<"span"> & { variant?: keyof typeof variants }) {
  return <span className={cn("inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-xs font-semibold", variants[variant], className)} {...props} />;
}
