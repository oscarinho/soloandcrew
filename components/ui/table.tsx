import type { ComponentProps } from "react";
import { cn } from "@/lib/cn";

export function Table({ className, ...props }: ComponentProps<"table">) {
  return (
    <div className="table-card">
      <table className={cn("data-table", className)} {...props} />
    </div>
  );
}
