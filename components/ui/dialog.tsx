"use client";

import * as Primitive from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import type { ComponentProps } from "react";
import { cn } from "@/lib/cn";
import { Button } from "./button";

export const Dialog = Primitive.Root;
export const DialogTrigger = Primitive.Trigger;
export const DialogClose = Primitive.Close;

export function DialogContent({ title, description, className, children, ...props }: ComponentProps<typeof Primitive.Content> & {
  title: string; description: string;
}) {
  return (
    <Primitive.Portal>
      <Primitive.Overlay className="fixed inset-0 z-40 bg-foreground/40" />
      <Primitive.Content className={cn("fixed top-1/2 left-1/2 z-50 max-h-[90dvh] w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 overflow-auto rounded-panel border border-border bg-card p-5 shadow-card", className)} {...props}>
        <div className="flex items-center justify-between gap-4">
          <Primitive.Title className="font-serif text-xl font-semibold">{title}</Primitive.Title>
          <Primitive.Close asChild>
            <Button variant="quiet" size="sm" aria-label="Cerrar"><X size={18} aria-hidden="true" /></Button>
          </Primitive.Close>
        </div>
        <Primitive.Description className="sr-only">{description}</Primitive.Description>
        {children}
      </Primitive.Content>
    </Primitive.Portal>
  );
}
