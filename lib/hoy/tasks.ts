type Candidate = {
  id: string;
  status: string;
  due_on: string | null;
  created_at: string;
  value_tag: string | null;
  contact_id: string | null;
  opportunity_id: string | null;
};

function byDate(a: Candidate, b: Candidate) {
  if (a.due_on !== b.due_on) {
    if (!a.due_on) return 1;
    if (!b.due_on) return -1;
    return a.due_on.localeCompare(b.due_on);
  }
  return Date.parse(a.created_at) - Date.parse(b.created_at) || a.id.localeCompare(b.id);
}

export function pickFollowUps<T extends Candidate>(tasks: readonly T[], limit = 3): T[] {
  return tasks.filter((task) => task.status !== "hecho" && (task.contact_id || task.opportunity_id))
    .sort(byDate).slice(0, limit);
}

export function pickImportant<T extends Candidate>(
  tasks: readonly T[], today: string, limit = 3, used: ReadonlySet<string> = new Set(),
): T[] {
  return tasks.filter((task) => task.status !== "hecho" && task.due_on && task.due_on <= today && !used.has(task.id))
    .sort((a, b) =>
      Number(a.due_on === today) - Number(b.due_on === today)
      || Number(b.value_tag === "vende") - Number(a.value_tag === "vende")
      || byDate(a, b),
    ).slice(0, limit);
}
