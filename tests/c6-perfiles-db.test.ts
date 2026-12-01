import { createHmac, randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import type { Database } from "@/lib/supabase/types";

const url = process.env.SUPABASE_TEST_URL ?? "";
const anonKey = process.env.SUPABASE_TEST_ANON_KEY ?? "";
const jwtSecret = process.env.SUPABASE_TEST_JWT_SECRET ?? "";
const workspace = "00000000-0000-0000-0000-0000000000b1";
const owner = "00000000-0000-0000-0000-0000000000a1";
const employee = "00000000-0000-0000-0000-0000000000a2";
const contractor = "00000000-0000-0000-0000-0000000000a3";
const viewer = "00000000-0000-0000-0000-0000000000a4";
const ownerAgent = "00000000-0000-0000-0000-0000000000e1";

function asUser(sub: string, agentGrantId?: string) {
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const header = encode({ alg: "HS256", typ: "JWT" });
  const payload = encode({
    sub, role: "authenticated", aud: "authenticated", exp: Math.floor(Date.now() / 1000) + 300,
    ...(agentGrantId ? { agent_grant_id: agentGrantId } : {}),
  });
  const message = `${header}.${payload}`;
  const signature = createHmac("sha256", jwtSecret).update(message).digest("base64url");
  return createClient<Database>(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { headers: { Authorization: `Bearer ${message}.${signature}` } },
  });
}

describe.skipIf(!url || !anonKey || !jwtSecret)("C6 perfiles de marca en Supabase", () => {
  it("crea dos perfiles con un solo predeterminado y limita las escrituras por rol", async () => {
    const db = asUser(owner);
    const staff = asUser(employee);
    const suffix = randomUUID().slice(0, 8);
    const marcaA = { workspace_id: workspace, name: "Marca A", slug: `marca-a-${suffix}`, is_default: true };
    const marcaB = { workspace_id: workspace, name: "Marca B", slug: `marca-b-${suffix}`, is_default: true };
    const first = await db.from("brand_profile").insert(marcaA).select("id, created_by").single();
    expect(first.error).toBeNull();
    const id = first.data!.id;
    try {
      expect(first.data?.created_by).toBe(owner);
      expect((await staff.from("brand_profile").insert(marcaB)).error?.code).toBe("23505");
      expect((await staff.from("brand_profile").insert({ ...marcaB, is_default: false })).error).toBeNull();

      for (const client of [asUser(contractor), asUser(viewer), asUser(owner, ownerAgent)]) {
        const visible = await client.from("brand_profile").select("id").eq("id", id).single();
        expect(visible.data?.id).toBe(id);
        expect((await client.from("brand_profile").insert({ ...marcaA, slug: `denegada-${suffix}` })).error?.code).toBe("42501");
        const updated = await client.from("brand_profile").update({ name: "Cambio denegado" }).eq("id", id).select("id");
        expect(updated.data).toEqual([]);
      }
      const outside = await asUser(randomUUID()).from("brand_profile").select("id").eq("id", id);
      expect(outside.error).toBeNull();
      expect(outside.data).toEqual([]);
      const changed = await staff.from("brand_profile").update({ voice: "Voz de prueba" }).eq("id", id).select("voice").single();
      expect(changed.data?.voice).toBe("Voz de prueba");
      expect((await db.from("content_piece").insert({
        workspace_id: workspace, brand_profile_id: id, title: "Pieza de prueba C6", channel: "otro", status: "borrador",
      })).error).toBeNull();
      expect((await db.from("brand_profile").delete().eq("id", id)).error?.code).toBe("42501");

      const audit = await db.from("audit_event").select("action")
        .eq("workspace_id", workspace).eq("target_id", id).eq("action", "crm.brand_profile.insert").single();
      expect(audit.data?.action).toBe("crm.brand_profile.insert");
    } finally {
      expect((await db.from("brand_profile").update({ is_default: false }).eq("id", id)).error).toBeNull();
    }
  });
});
