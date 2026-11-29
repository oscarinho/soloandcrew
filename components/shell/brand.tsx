import { Layers2 } from "lucide-react";
import Link from "next/link";

export function Brand() {
  return (
    <Link href="/espacio" className="flex w-fit items-center gap-2.5 rounded-control text-xl leading-none font-semibold">
      <span className="grid size-8 place-items-center rounded-2xl bg-accent text-accent-foreground">
        <Layers2 size={18} strokeWidth={1.8} aria-hidden="true" />
      </span>
      <span>Solo &amp; Crew</span>
    </Link>
  );
}
