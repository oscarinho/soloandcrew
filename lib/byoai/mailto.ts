import { validateEmail } from "@/lib/crm/validation";

const MAILBOX = /^[a-z0-9.!$'*+/=^_`{|}~-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i;

export function buildMailto(email: string | null, subject: string, body: string): string | null {
  if (!email || /[^\x21-\x7e]/.test(email) || !MAILBOX.test(email)) return null;
  const checked = validateEmail(email);
  if (!checked.ok || !checked.value) return null;
  const [local, domain] = checked.value.split("@");
  const safeSubject = subject.replace(/[\r\n]+/g, " ");
  return `mailto:${encodeURIComponent(local)}@${domain}?subject=${encodeURIComponent(safeSubject)}&body=${encodeURIComponent(body)}`;
}
