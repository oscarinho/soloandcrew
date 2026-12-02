import { createHmac, randomUUID } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { countPendingApprovals } from "@/lib/approvals/count";
import type { Database } from "@/lib/supabase/types";

const url = process.env.SUPABASE_TEST_URL ?? "";
const anon = process.env.SUPABASE_TEST_ANON_KEY ?? "";
const service = process.env.SUPABASE_TEST_SERVICE_ROLE_KEY ?? "";
const secret = process.env.SUPABASE_TEST_JWT_SECRET ?? "";
const auth = { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false };
const workspace = "00000000-0000-0000-0000-0000000000b1";
const owner = "00000000-0000-0000-0000-0000000000a1";
const viewer = "00000000-0000-0000-0000-0000000000a4";
const ownerMember = "00000000-0000-0000-0000-0000000000c1";
const otherProject = "00000000-0000-0000-0000-0000000000f2";

function asUser(sub: string) {
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const token = encode({ alg: "HS256", typ: "JWT" }) + "." + encode({
    sub, aud: "authenticated", role: "authenticated", exp: Math.floor(Date.now() / 1000) + 300,
  });
  const signature = createHmac("sha256", secret).update(token).digest("base64url");
  return createClient<Database>(url, anon, { auth, global: { headers: { Authorization: "Bearer " + token + "." + signature } } });
}

async function visiblePendingIds(db: SupabaseClient<Database>) {
  const { data, error } = await db.from("change_proposal").select("id").eq("status", "pending");
  expect(error).toBeNull();
  return (data ?? []).map(({ id }) => id);
}

describe.skipIf(!(url && anon && service && secret))("U3 · conteo bajo RLS", () => {
  let admin: SupabaseClient<Database>;
  let outsider: string | undefined;
  const separateWorkspace = randomUUID();
  const separateMember = randomUUID();
  const ownProposal = randomUUID();
  const separateProposal = randomUUID();

  beforeAll(async () => {
    admin = createClient<Database>(url, service, { auth });
    const { data, error } = await admin.auth.admin.createUser({ email: "u3-" + separateWorkspace + "@example.test", email_confirm: true });
    expect(error).toBeNull();
    outsider = data.user?.id;
    if (!outsider) throw new Error("Falta el usuario de prueba.");
    expect((await admin.from("workspace").insert({ id: separateWorkspace, name: "Prueba U3", created_by: outsider })).error).toBeNull();
    expect((await admin.from("membership").insert({
      id: separateMember, workspace_id: separateWorkspace, user_id: outsider, role: "owner", status: "active",
    })).error).toBeNull();
    expect((await admin.from("change_proposal").insert([
      { id: ownProposal, workspace_id: workspace, proposed_by: ownerMember, proposal_type: "content", resource_type: "project", resource_id: otherProject, payload: {} },
      { id: separateProposal, workspace_id: separateWorkspace, proposed_by: separateMember, proposal_type: "content", resource_type: "project", resource_id: randomUUID(), payload: {} },
    ])).error).toBeNull();
  });

  afterAll(async () => {
    if (!admin) return;
    await admin.from("change_proposal").delete().in("id", [ownProposal, separateProposal]);
    await admin.from("workspace").delete().eq("id", separateWorkspace);
    if (outsider) await admin.auth.admin.deleteUser(outsider);
  });

  it("cuenta las propuestas pendientes que ve el owner", async () => {
    const db = asUser(owner);
    const ids = await visiblePendingIds(db);
    expect(ids).toContain(ownProposal);
    expect(ids).not.toContain(separateProposal);
    expect(await countPendingApprovals(db)).toBe(ids.length);
  });

  it("un owner de otro espacio solo cuenta los pendientes de su espacio", async () => {
    const db = asUser(outsider!);
    expect(await visiblePendingIds(db)).toEqual([separateProposal]);
    expect(await countPendingApprovals(db)).toBe(1);
  });

  it("el viewer solo cuenta las propuestas que ya puede listar", async () => {
    const db = asUser(viewer);
    const ids = await visiblePendingIds(db);
    expect(ids).not.toContain(ownProposal);
    expect(ids).not.toContain(separateProposal);
    expect(await countPendingApprovals(db)).toBe(ids.length);
  });
});
