import { CalendarDays, Clock3, Search, Sun } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/ui/page-header";
import Link from "next/link";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { contactNames, crmPermissions, currentRole, searchContacts } from "@/lib/crm/queries";
import { normalizeSearchTerm, SEARCH_MAX } from "@/lib/crm/search";
import { addDays, dueBucket, todayIn, formatDay } from "@/lib/dates";
import { createClient } from "@/lib/supabase/server";
import { opportunityTitles, TASK_COLUMNS, TASK_LIMIT, type TaskRow } from "@/lib/tasks/queries";
import { DoneButton, TaskFlash, TaskMeta } from "./tareas/ui";

type Props = { searchParams: Promise<{ ok?: string; error?: string; contacto?: string }> };

const SECTIONS = [
  { key: "vencida", icon: Clock3, variant: "alert", title: "Vencidas", empty: "Nada vencido." },
  { key: "hoy", icon: Sun, variant: "primary", title: "Hoy", empty: "Nada para hoy." },
  { key: "proximos", icon: CalendarDays, variant: "muted", title: "Próximos 7 días", empty: "Nada en los próximos 7 días." },
] as const;

// Hoy: tareas no hechas vencidas, de hoy y de los próximos 7 días (zona del perfil).
export default function HoyPage(props: Props) {
  return (
    <section>
      <Suspense fallback={<p>Cargando…</p>}>
        <Hoy {...props} />
      </Suspense>
    </section>
  );
}

async function Hoy({ searchParams }: Props) {
  const sp = await searchParams;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login?next=/espacio");
  const [{ data: ws }, { data: profile }] = await Promise.all([
    supabase.from("workspace").select("id").order("created_at").limit(1),
    supabase.from("profile").select("timezone").eq("user_id", user.id).maybeSingle(),
  ]);
  const workspaceId = ws?.[0]?.id;
  // Sin espacio, el layout ya muestra el aviso.
  if (!workspaceId) return null;

  const today = todayIn(profile?.timezone);
  const [dated, undated, role] = await Promise.all([
    supabase
      .from("task")
      .select(TASK_COLUMNS)
      .eq("workspace_id", workspaceId)
      .neq("status", "hecho")
      .lte("due_on", addDays(today, 7))
      .order("due_on")
      .order("created_at")
      .limit(TASK_LIMIT),
    supabase
      .from("task")
      .select("id", { count: "exact", head: true })
      .eq("workspace_id", workspaceId)
      .neq("status", "hecho")
      .is("due_on", null),
    currentRole(supabase, workspaceId),
  ]);
  const tasks: TaskRow[] = dated.data ?? [];
  const canWrite = crmPermissions(role).canWrite;
  // Buscador de contacto para registrar una conversación (C4).
  const term = normalizeSearchTerm(sp.contacto);
  const found = canWrite && term ? await searchContacts(supabase, workspaceId, term, 1) : null;
  const [cNames, oTitles] = await Promise.all([
    contactNames(
      supabase,
      tasks.map((t) => t.contact_id),
    ),
    opportunityTitles(
      supabase,
      tasks.map((t) => t.opportunity_id),
    ),
  ]);
  const linkLabel = (t: TaskRow) =>
    (t.opportunity_id && oTitles.get(t.opportunity_id)) || (t.contact_id && cNames.get(t.contact_id)) || null;

  return (
    <>
      <PageHeader title="Hoy" description={<time dateTime={today}>{formatDay(today)}</time>} />
      <TaskFlash ok={sp.ok} error={sp.error} />
      {dated.error && <ErrorState />}

      {!dated.error && (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {SECTIONS.map((s) => {
            const items = tasks.filter((t) => dueBucket(t.due_on, today) === s.key);
            return (
              <Card key={s.key} className={s.key === "proximos" ? "sm:col-span-2 xl:col-span-1" : undefined}>
                <div className="flex items-center justify-between gap-2 border-b border-border pb-3">
                  <h2 className="flex items-center gap-2">
                    <s.icon size={17} className={s.key === "vencida" ? "text-destructive" : "text-primary"} aria-hidden="true" />
                    {s.title}
                  </h2>
                  <Badge variant={s.variant}>{items.length}</Badge>
                </div>
                {items.length === 0 ? (
                  <EmptyState title={s.empty} icon={s.icon} compact />
                ) : (
                  <ul className="divide-y divide-border">
                    {items.map((t) => (
                      <li key={t.id} className="flex items-start justify-between gap-3 py-3">
                        <div className="min-w-0">
                          <strong className="break-words text-sm">{t.title}</strong>
                          <div className="text-xs text-muted-foreground"><TaskMeta task={t} linkLabel={linkLabel(t)} /></div>
                        </div>
                        {canWrite && <DoneButton id={t.id} back="/espacio" />}
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
            );
          })}
        </div>
      )}

      <p className="my-5 flex flex-wrap items-center justify-between gap-3 text-sm">
        <Badge>Sin fecha: {undated.count ?? 0}</Badge>
        <Link href="/espacio/tareas" className="font-semibold">Ver todas las tareas →</Link>
      </p>

      {canWrite && (
        <Card className="space-y-3">
          <h2>Registrar conversación</h2>
          <form action="/espacio" method="get" className="flex max-w-xl flex-col gap-2 sm:flex-row">
            <Input
              name="contacto"
              aria-label="Buscar contacto"
              placeholder="Nombre, correo o empresa"
              maxLength={SEARCH_MAX}
              defaultValue={term}
            />
            <Button type="submit" variant="secondary"><Search size={16} aria-hidden="true" /> Buscar</Button>
          </form>
          {found && found.error && <p role="alert">No se pudo buscar.</p>}
          {found && !found.error && found.rows.length === 0 && <p>Sin resultados.</p>}
          {found && found.rows.length > 0 && (
            <ul className="divide-y divide-border">
              {found.rows.map((c) => (
                <li key={c.id} className="py-2 text-sm">
                  <Link href={`/espacio/personas/${c.id}?registrar=1&from=hoy#conversaciones`}>{c.full_name}</Link>
                  {c.email && <> · {c.email}</>}
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}
    </>
  );
}
