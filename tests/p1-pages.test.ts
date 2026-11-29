// P1 — Páginas. Unitarias (markdown con casos XSS, etiquetas, plantillas) siempre;
// las de base de datos al estilo N4 (JWT firmados contra el Supabase local del job
// `db` de CI; sin SUPABASE_TEST_* se saltan). Usa un workspace propio.
import { createHmac, randomUUID } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ilikeOrFilter } from "@/lib/crm/search";
import { escapeHtml, renderInline, renderMarkdown } from "@/lib/markdown";
import {
  TEMPLATES,
  normalizeTags,
  parseTagsInput,
  parseTemplate,
  validatePage,
  validatePageCompany,
} from "@/lib/pages/validation";

// ---------------------------------------------------------------------------
// Unitarias: markdown
// ---------------------------------------------------------------------------

// Ninguna etiqueta fuera de las que emite el renderizador.
const ALLOWED_TAGS = new Set(["h1", "h2", "h3", "h4", "h5", "h6", "p", "br", "strong", "em", "ul", "ol", "li", "a"]);

function expectSafe(html: string) {
  for (const m of html.matchAll(/<\/?([a-zA-Z][a-zA-Z0-9]*)([^>]*)>/g)) {
    const tag = m[1].toLowerCase();
    expect(ALLOWED_TAGS.has(tag)).toBe(true);
    const attrs = m[0].startsWith("</") ? "" : m[2];
    // Los únicos atributos son href y rel de <a>.
    if (tag === "a" && !m[0].startsWith("</")) {
      expect(attrs).toMatch(/^ href="https?:\/\/[^"<>\s]*" rel="noopener noreferrer nofollow"$/);
    } else {
      expect(attrs).toBe("");
    }
  }
}

describe("markdown: formato", () => {
  it("títulos, negritas, cursivas y párrafos", () => {
    expect(renderMarkdown("# Hola")).toBe("<h1>Hola</h1>");
    expect(renderMarkdown("### Sub")).toBe("<h3>Sub</h3>");
    expect(renderMarkdown("Un **fuerte** y *suave* y _otro_")).toBe(
      "<p>Un <strong>fuerte</strong> y <em>suave</em> y <em>otro</em></p>",
    );
    expect(renderMarkdown("línea 1\nlínea 2\n\notro párrafo")).toBe("<p>línea 1<br>línea 2</p>\n<p>otro párrafo</p>");
    expect(renderMarkdown("#sin espacio")).toBe("<p>#sin espacio</p>");
  });

  it("listas con y sin orden", () => {
    expect(renderMarkdown("- uno\n- dos")).toBe("<ul><li>uno</li><li>dos</li></ul>");
    expect(renderMarkdown("1. uno\n2. dos")).toBe("<ol><li>uno</li><li>dos</li></ol>");
    expect(renderMarkdown("- a\n1. b")).toBe("<ul><li>a</li></ul>\n<ol><li>b</li></ol>");
  });

  it("enlaces http(s) y las cursivas no tocan la URL", () => {
    expect(renderInline("[Sitio](https://example.com/a_b_c?x=1&y=2)")).toBe(
      '<a href="https://example.com/a_b_c?x=1&amp;y=2" rel="noopener noreferrer nofollow">Sitio</a>',
    );
    expect(renderInline("[**Negrita**](http://example.com)")).toBe(
      '<a href="http://example.com" rel="noopener noreferrer nofollow"><strong>Negrita</strong></a>',
    );
  });

  it("vacío no produce nada", () => {
    expect(renderMarkdown("")).toBe("");
    expect(renderMarkdown("\n\n  \n")).toBe("");
  });

  it("las plantillas se renderizan sin HTML extraño", () => {
    for (const t of Object.values(TEMPLATES)) expectSafe(renderMarkdown(t.body));
    expect(renderMarkdown(TEMPLATES.reunion.body)).toContain("<h1>Reunión</h1>");
  });
});

describe("markdown: XSS", () => {
  it("<script> se muestra como texto", () => {
    const html = renderMarkdown("<script>alert('x')</script>");
    expect(html).toBe("<p>&lt;script&gt;alert(&#39;x&#39;)&lt;/script&gt;</p>");
    expectSafe(html);
  });

  it("<img onerror> se muestra como texto", () => {
    const html = renderMarkdown('<img src=x onerror="alert(1)">');
    expect(html).not.toContain("<img");
    expect(html).toContain("&lt;img src=x onerror=&quot;alert(1)&quot;&gt;");
    expectSafe(html);
  });

  it("javascript: no se convierte en enlace", () => {
    for (const src of [
      "[clic](javascript:alert(1))",
      "[clic](JaVaScRiPt:alert(1))",
      "[clic]( javascript:alert(1))",
      "[clic](data:text/html,<script>alert(1)</script>)",
      "[clic](//evil.example)",
    ]) {
      const html = renderMarkdown(src);
      expect(html).not.toContain("<a");
      expect(html.toLowerCase()).not.toContain("href=");
      expectSafe(html);
    }
  });

  it("comillas en enlaces no rompen el atributo", () => {
    const html = renderMarkdown('[x](https://example.com/"onmouseover="alert(1))');
    expectSafe(html);
    expect(html).not.toMatch(/"\s*onmouseover=/);
    const single = renderMarkdown("[x](https://example.com/'onmouseover='alert(1))");
    expectSafe(single);
    expect(single).not.toMatch(/'\s*onmouseover=/);
    // Comillas y etiquetas en el texto del enlace también se escapan.
    expect(renderInline('[a"b<i>](https://example.com)')).toBe(
      '<a href="https://example.com" rel="noopener noreferrer nofollow">a&quot;b&lt;i&gt;</a>',
    );
  });

  it("HTML dentro de títulos, listas y negritas sigue escapado", () => {
    const html = renderMarkdown("# <b>x</b>\n- <iframe src=x>\n\n**<svg onload=alert(1)>**");
    expectSafe(html);
    expect(html).toContain("&lt;iframe src=x&gt;");
    expect(html).toContain("<strong>&lt;svg onload=alert(1)&gt;</strong>");
  });

  it("no se pueden fabricar los marcadores internos de enlace", () => {
    const html = renderMarkdown("\u00000\u0001 [a](https://example.com)");
    expectSafe(html);
    expect(html.match(/<a /g)?.length).toBe(1);
  });

  it("escapeHtml escapa los cinco caracteres", () => {
    expect(escapeHtml(`&<>"'`)).toBe("&amp;&lt;&gt;&quot;&#39;");
  });
});

// ---------------------------------------------------------------------------
// Unitarias: etiquetas, validación y búsqueda
// ---------------------------------------------------------------------------

describe("etiquetas", () => {
  it("minúsculas, sin espacios sobrantes, sin vacías ni repetidas", () => {
    expect(normalizeTags(["Ventas", " ventas ", "REUNIÓN", "", "  ", "Cliente   Nuevo"])).toEqual([
      "ventas",
      "reunión",
      "cliente nuevo",
    ]);
    expect(parseTagsInput("Ventas, reunión ,VENTAS,,")).toEqual({ ok: true, value: ["ventas", "reunión"] });
    expect(parseTagsInput(undefined)).toEqual({ ok: true, value: [] });
  });

  it("límites: 20 etiquetas de hasta 40 caracteres", () => {
    const many = Array.from({ length: 21 }, (_, i) => `t${i}`).join(",");
    expect(parseTagsInput(many).ok).toBe(false);
    expect(parseTagsInput("a".repeat(41)).ok).toBe(false);
    expect(parseTagsInput("a".repeat(40)).ok).toBe(true);
  });
});

describe("validación de páginas", () => {
  it("título obligatorio, cuerpo hasta 100 000 y etiquetas normalizadas", () => {
    expect(validatePage({ title: "", body_md: "x" }).ok).toBe(false);
    expect(validatePage({ title: "T", body_md: "a".repeat(100001) }).ok).toBe(false);
    expect(validatePage({ title: " Acta ", body_md: "hola\r\n", tags: "Reunión, Cliente" })).toEqual({
      ok: true,
      value: { title: "Acta", body_md: "hola", tags: ["reunión", "cliente"] },
    });
  });

  it("empresa opcional y uuid; plantillas conocidas", () => {
    expect(validatePageCompany({ company_id: "" })).toEqual({ ok: true, value: null });
    expect(validatePageCompany({ company_id: "x" }).ok).toBe(false);
    expect(parseTemplate("reunion")).toBe("reunion");
    expect(parseTemplate("toString")).toBeNull();
    expect(parseTemplate(undefined)).toBeNull();
  });

  it("la búsqueda escapa comodines y comillas", () => {
    const filter = ilikeOrFilter(["title", "body_md"], 'a%_"b');
    expect(filter).toBe(String.raw`title.ilike."*a\\%\\_\"b*",body_md.ilike."*a\\%\\_\"b*"`);
  });
});

// ---------------------------------------------------------------------------
// Base de datos
// ---------------------------------------------------------------------------

const env = {
  url: process.env.SUPABASE_TEST_URL ?? "",
  anonKey: process.env.SUPABASE_TEST_ANON_KEY ?? "",
  serviceKey: process.env.SUPABASE_TEST_SERVICE_ROLE_KEY ?? "",
  jwtSecret: process.env.SUPABASE_TEST_JWT_SECRET ?? "",
};
const hasDb = Boolean(env.url && env.anonKey && env.serviceKey && env.jwtSecret);

type Db = SupabaseClient;

function signJwt(sub: string, extra: Record<string, unknown> = {}): string {
  const b64url = (s: string) => Buffer.from(s).toString("base64url");
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const payload = b64url(
    JSON.stringify({ sub, role: "authenticated", aud: "authenticated", iat: now, exp: now + 3600, ...extra }),
  );
  const signature = createHmac("sha256", env.jwtSecret).update(`${header}.${payload}`).digest("base64url");
  return `${header}.${payload}.${signature}`;
}

const noSession = { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false };

function asUser(sub: string, extra: Record<string, unknown> = {}): Db {
  return createClient(env.url, env.anonKey, {
    auth: noSession,
    global: { headers: { Authorization: `Bearer ${signJwt(sub, extra)}` } },
  });
}

type Who = "owner" | "employee" | "contractor" | "viewer";
const WHO: Who[] = ["owner", "employee", "contractor", "viewer"];

describe.skipIf(!hasDb)("P1 páginas (base de datos)", () => {
  let admin: Db;
  const ws = randomUUID();
  const users = {} as Record<Who, string>;
  const members = Object.fromEntries(WHO.map((k) => [k, randomUUID()])) as Record<Who, string>;
  const company = { assigned: randomUUID(), other: randomUUID() };
  const agentGrant = randomUUID();
  const createdUsers: string[] = [];
  const pages = { internal: "", assigned: "", other: "" };

  async function newUser(prefix: string): Promise<string> {
    const { data, error } = await admin.auth.admin.createUser({
      email: `${prefix}-${randomUUID()}@example.test`,
      email_confirm: true,
    });
    if (error || !data.user) throw new Error(`createUser: ${error?.message}`);
    createdUsers.push(data.user.id);
    return data.user.id;
  }

  async function newPage(db: Db, extra: Record<string, unknown> = {}) {
    return db
      .from("page")
      .insert({ workspace_id: ws, title: "Página de prueba", body_md: "Texto", ...extra })
      .select("id, tags")
      .single();
  }

  async function visibleIds(db: Db): Promise<string[]> {
    const { data, error } = await db.from("page").select("id").eq("workspace_id", ws);
    expect(error).toBeNull();
    return (data ?? []).map((r) => r.id as string);
  }

  beforeAll(async () => {
    admin = createClient(env.url, env.serviceKey, { auth: noSession });
    for (const k of WHO) users[k] = await newUser(`p1-${k}`);
    expect(
      (await admin.from("workspace").insert({ id: ws, name: "P1 temporal", created_by: users.owner })).error,
    ).toBeNull();
    expect(
      (
        await admin
          .from("membership")
          .insert(WHO.map((k) => ({ id: members[k], workspace_id: ws, user_id: users[k], role: k, status: "active" })))
      ).error,
    ).toBeNull();
    expect(
      (
        await admin.from("company").insert([
          { id: company.assigned, workspace_id: ws, name: "P1 asignada" },
          { id: company.other, workspace_id: ws, name: "P1 reservada" },
        ])
      ).error,
    ).toBeNull();
    expect(
      (
        await admin.from("access_grant").insert(
          (["contractor", "viewer"] as const).map((k) => ({
            workspace_id: ws,
            membership_id: members[k],
            resource_type: "client",
            resource_id: company.assigned,
            granted_by: users.owner,
          })),
        )
      ).error,
    ).toBeNull();
    expect(
      (
        await admin.from("agent_grant").insert({
          id: agentGrant,
          workspace_id: ws,
          on_behalf_of: members.owner,
          name: "P1 agente del dueño",
          scopes: ["read", "propose"],
          created_by: users.owner,
        })
      ).error,
    ).toBeNull();

    const owner = asUser(users.owner);
    const internal = await newPage(owner, { title: "Interna" });
    const assigned = await newPage(owner, { title: "Asignada", company_id: company.assigned });
    const other = await newPage(owner, { title: "Reservada", company_id: company.other });
    expect([internal.error, assigned.error, other.error]).toEqual([null, null, null]);
    pages.internal = internal.data!.id as string;
    pages.assigned = assigned.data!.id as string;
    pages.other = other.data!.id as string;
  });

  afterAll(async () => {
    if (!admin) return;
    // La cascada del workspace borra páginas, empresas y auditoría.
    await admin.from("workspace").delete().eq("id", ws);
    for (const u of createdUsers) await admin.auth.admin.deleteUser(u);
  });

  it("1. etiquetas normalizadas en la base de datos (aunque el cliente no lo haga)", async () => {
    const owner = asUser(users.owner);
    const { data, error } = await newPage(owner, { tags: ["Ventas", " ventas ", "REUNIÓN", "", "Cliente   Nuevo"] });
    expect(error).toBeNull();
    expect(data!.tags).toEqual(["ventas", "reunión", "cliente nuevo"]);
    const upd = await owner.from("page").update({ tags: ["  OFERTA "] }).eq("id", data!.id).select("tags").single();
    expect(upd.data!.tags).toEqual(["oferta"]);
    const tooMany = await newPage(owner, { tags: Array.from({ length: 21 }, (_, i) => `t${i}`) });
    expect(tooMany.error).not.toBeNull();
    const tooLong = await newPage(owner, { tags: ["a".repeat(41)] });
    expect(tooLong.error).not.toBeNull();
  });

  it("2. el owner crea desde la plantilla Reunión y la encuentra por búsqueda y por etiqueta", async () => {
    const owner = asUser(users.owner);
    const { data, error } = await newPage(owner, {
      title: "Reunión con P1 asignada",
      body_md: `${TEMPLATES.reunion.body}\n\nAcordamos la propuesta zafiro-p1.`,
      tags: ["Reunión", "Seguimiento"],
    });
    expect(error).toBeNull();
    const id = data!.id as string;
    const byText = await owner
      .from("page")
      .select("id")
      .eq("workspace_id", ws)
      .or(ilikeOrFilter(["title", "body_md"], "ZAFIRO-p1")!);
    expect(byText.data?.map((r) => r.id)).toEqual([id]);
    const byTag = await owner.from("page").select("id").eq("workspace_id", ws).contains("tags", ["seguimiento"]);
    expect(byTag.data?.map((r) => r.id)).toEqual([id]);
    // Un <script> se guarda tal cual; el renderizador lo muestra como texto.
    const xss = await newPage(owner, { body_md: "<script>alert(1)</script>" });
    expect(xss.error).toBeNull();
    const stored = await owner.from("page").select("body_md").eq("id", xss.data!.id).single();
    expect(renderMarkdown(stored.data!.body_md as string)).toBe("<p>&lt;script&gt;alert(1)&lt;/script&gt;</p>");
  });

  it("3. contractor: lee y edita solo las páginas de su empresa; no crea sin empresa ni en otra", async () => {
    const contractor = asUser(users.contractor);
    const ids = await visibleIds(contractor);
    expect(ids).toContain(pages.assigned);
    expect(ids).not.toContain(pages.internal);
    expect(ids).not.toContain(pages.other);

    const mine = await newPage(contractor, { company_id: company.assigned, tags: ["Caso"] });
    expect(mine.error).toBeNull();
    expect((await newPage(contractor)).error?.code).toBe("42501");
    expect((await newPage(contractor, { company_id: company.other })).error?.code).toBe("42501");

    const edit = await contractor.from("page").update({ title: "Editada" }).eq("id", pages.assigned).select("id");
    expect(edit.data?.length).toBe(1);
    const editOther = await contractor.from("page").update({ title: "No" }).eq("id", pages.other).select("id");
    expect(editOther.data ?? []).toEqual([]);
    // No saca una página de su alcance moviéndola a otra empresa.
    const move = await contractor.from("page").update({ company_id: company.other }).eq("id", mine.data!.id);
    expect(move.error?.code).toBe("42501");
    // No borra.
    await contractor.from("page").delete().eq("id", pages.assigned);
    expect((await admin.from("page").select("id").eq("id", pages.assigned)).data?.length).toBe(1);
  });

  it("4. viewer: solo lee las páginas de su empresa y no escribe", async () => {
    const viewer = asUser(users.viewer);
    const ids = await visibleIds(viewer);
    expect(ids).toContain(pages.assigned);
    expect(ids).not.toContain(pages.internal);
    expect(ids).not.toContain(pages.other);
    expect((await newPage(viewer, { company_id: company.assigned })).error?.code).toBe("42501");
    const edit = await viewer
      .from("page")
      .update({ archived_at: new Date().toISOString() })
      .eq("id", pages.assigned)
      .select("id");
    expect(edit.data ?? []).toEqual([]);
  });

  it("5. employee ve todo; el agente solo lee; un extraño no ve nada", async () => {
    const employeeIds = await visibleIds(asUser(users.employee));
    expect(employeeIds).toEqual(expect.arrayContaining([pages.internal, pages.assigned, pages.other]));

    const agent = asUser(users.owner, { agent_grant_id: agentGrant });
    expect(await visibleIds(agent)).toEqual(expect.arrayContaining([pages.internal, pages.assigned]));
    expect((await newPage(agent)).error?.code).toBe("42501");
    const agentEdit = await agent.from("page").update({ title: "Agente" }).eq("id", pages.internal).select("id");
    expect(agentEdit.data ?? []).toEqual([]);

    const outsider = await newUser("p1-outsider");
    expect(await visibleIds(asUser(outsider))).toEqual([]);
  });

  it("6. archivar oculta la página de las activas y la auditoría registra los cambios", async () => {
    const owner = asUser(users.owner);
    const { data } = await newPage(owner, { title: "Para archivar" });
    const id = data!.id as string;
    const arch = await owner
      .from("page")
      .update({ archived_at: new Date().toISOString() })
      .eq("id", id)
      .select("archived_at");
    expect(arch.data?.[0]?.archived_at).not.toBeNull();
    const active = await owner.from("page").select("id").eq("workspace_id", ws).is("archived_at", null);
    expect(active.data?.map((r) => r.id)).not.toContain(id);
    const audit = await admin.from("audit_event").select("action").eq("target_id", id);
    expect(audit.data?.map((r) => r.action)).toEqual(expect.arrayContaining(["crm.page.insert", "crm.page.update"]));
  });
});
