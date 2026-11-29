import type { ComponentProps } from "react";
import { cn } from "@/lib/cn";

// Estas pestañas cambian la URL y conservan la navegación y los filtros del servidor.
export function Tabs({ className, ...props }: ComponentProps<"nav">) {
  return <nav className={cn("filter-strip w-fit", className)} {...props} />;
}
