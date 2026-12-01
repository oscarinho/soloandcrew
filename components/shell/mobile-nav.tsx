"use client";

import { Menu } from "lucide-react";
import { useState } from "react";
import { EspacioNav } from "@/app/espacio/nav";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";

export function MobileNav({ pendingApprovals = 0 }: { pendingApprovals?: number }) {
  const [open, setOpen] = useState(false);

  return (
    <div className="lg:hidden">
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogTrigger asChild>
          <Button variant="secondary" size="sm" className="size-9 px-0" aria-label="Abrir menú">
            <Menu size={18} aria-hidden="true" />
          </Button>
        </DialogTrigger>
        <DialogContent
          title="Solo & Crew"
          description="Navegación del espacio"
          className="top-0 bottom-0 left-0 max-h-none w-[min(18rem,calc(100vw-2rem))] translate-x-0 translate-y-0 rounded-none rounded-r-panel border-sidebar-border bg-sidebar text-sidebar-foreground"
        >
          <div className="mt-5">
            <EspacioNav onNavigate={() => setOpen(false)} pendingApprovals={pendingApprovals} />
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
