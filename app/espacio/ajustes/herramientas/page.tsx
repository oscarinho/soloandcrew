import Link from "next/link";
import { PageHeader } from "@/components/ui/page-header";
import { TOOL_SECTIONS } from "@/lib/nav";

export default function HerramientasPage() {
  return (
    <section>
      <PageHeader title="Más herramientas" />
      <ul className="divide-y divide-border rounded-card border border-border bg-card px-4">
        {TOOL_SECTIONS.map(({ href, label, description }) => (
          <li key={href} className="py-2">
            <Link href={href} className="inline-flex min-h-11 items-center font-semibold">{label}</Link>
            <p className="pb-2 text-sm text-muted-foreground">{description}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
