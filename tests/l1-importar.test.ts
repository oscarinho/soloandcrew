import { createHmac, randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import type { Database } from "@/lib/supabase/types";

const url = process.env.SUPABASE_TEST_URL ?? "";
const anon = process.env.SUPABASE_TEST_ANON_KEY ?? "";
const service = process.env.SUPABASE_TEST_SERVICE_ROLE_KEY ?? "";
const secret = process.env.SUPABASE_TEST_JWT_SECRET ?? "";
const auth = { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false };
const workspace = "00000000-0000-0000-0000-0000000000b1";
const owner = "00000000-0000-0000-0000-0000000000a1";
const viewer = "00000000-0000-0000-0000-0000000000a4";
const employee = "00000000-0000-0000-0000-0000000000a2";
const employeeGrant = "00000000-0000-0000-0000-0000000000e2";

function asUser(sub: string, grant?: string) {
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const token = encode({ alg: "HS256", typ: "JWT" }) + "." + encode({
    sub, aud: "authenticated", role: "authenticated", exp: Math.floor(Date.now() / 1000) + 300,
    ...(grant ? { agent_grant_id: grant } : {}),
  });
  const signature = createHmac("sha256", secret).update(token).digest("base64url");
  return createClient<Database>(url, anon, { auth, global: { headers: { Authorization: "Bearer " + token + "." + signature } } });
}

describe.skipIf(!(url && anon && service && secret))("Importación de documentos (L1)", () => {
  it("mantiene import_key única en cada workspace y permite actualizar el documento existente", async () => {
    const admin = createClient<Database>(url, service, { auth });
    const user = asUser(owner);
    const second = randomUUID();
    const id = randomUUID();
    const key = "obsidian:Notas/" + id + ".md";
    try {
      expect((await admin.from("workspace").insert({ id: second, name: "Prueba L1", created_by: owner })).error).toBeNull();
      expect((await admin.from("membership").insert({ workspace_id: second, user_id: owner, role: "owner", status: "active" })).error).toBeNull();

      expect((await user.from("doc").insert({ id, workspace_id: workspace, import_key: key, title: "Nota" })).error).toBeNull();
      expect((await user.from("doc").insert({ workspace_id: workspace, import_key: key })).error?.code).toBe("23505");
      expect((await user.from("doc").insert({ workspace_id: second, import_key: key })).error).toBeNull();
      const updated = await user.from("doc").update({ title: "Nota actualizada" }).eq("workspace_id", workspace)
        .eq("import_key", key).eq("version", 1).select("id,title,version").single();
      expect(updated.data).toEqual({ id, title: "Nota actualizada", version: 2 });
      const other = await user.from("doc").select("title").eq("workspace_id", second).eq("import_key", key).single();
      expect(other.data?.title).toBe("");
    } finally {
      await admin.from("doc").delete().eq("id", id);
      await admin.from("workspace").delete().eq("id", second);
    }
  });

  it("un viewer no puede importar", async () => {
    const result = await asUser(viewer).from("doc").insert({ workspace_id: workspace, import_key: "notion:Vista.md" });
    expect(result.error?.code).toBe("42501");
  });

  it("un agente no puede escribir doc aunque represente a un empleado", async () => {
    const admin = createClient<Database>(url, service, { auth });
    const result = await asUser(employee, employeeGrant).from("doc").insert({ workspace_id: workspace, import_key: "obsidian:Agente.md" });
    expect(result.error?.code).toBe("42501");
    const key = "obsidian:" + randomUUID() + ".md";
    const row = await asUser(employee).from("doc").insert({ workspace_id: workspace, import_key: key, title: "Control" }).select("id").single();
    expect(row.error).toBeNull();
    if (!row.data) throw new Error("Falta el documento de control.");
    try {
      const agent = asUser(employee, employeeGrant);
      const canRead = await agent.from("doc").select("id").eq("id", row.data.id).single();
      expect(canRead.data?.id).toBe(row.data.id);
      const changed = await agent.from("doc").update({ title: "Cambio" }).eq("id", row.data.id).select("id");
      expect(changed.data ?? []).toEqual([]);
      const after = await admin.from("doc").select("title").eq("id", row.data.id).single();
      expect(after.data?.title).toBe("Control");
    } finally {
      await admin.from("doc").delete().eq("id", row.data.id);
    }
  });
});
