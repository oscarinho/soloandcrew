import type { ComponentProps } from "react";
import { cn } from "@/lib/cn";

const variants = {
  primary: "border-primary bg-primary text-primary-foreground hover:bg-primary/90",
  secondary: "border-border bg-card text-foreground hover:bg-muted",
  quiet: "border-transparent bg-transparent text-primary hover:bg-primary/10",
  destructive: "border-destructive bg-destructive text-white hover:bg-destructive/90",
};

const sizes = {
  sm: "min-h-8 px-2.5 py-1 text-xs",
  md: "min-h-10 px-4 py-2 text-sm",
  lg: "min-h-11 px-5 py-2 text-base",
};

type ButtonProps = ComponentProps<"button"> & {
  variant?: keyof typeof variants;
  size?: keyof typeof sizes;
};

export function Button({ type = "button", variant = "primary", size = "md", className, ...props }: ButtonProps) {
  return (
    <button type={type} data-ui className={cn(
      "inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 rounded-control border font-semibold",
      "disabled:pointer-events-none disabled:opacity-60",
      variants[variant], sizes[size], className,
    )} {...props} />
  );
}
