// F1 — sin sesión, el login conserva la sección pedida sin abrir redirecciones.
import { describe, expect, it } from "vitest";
import { loginPathWithNext, requiresSession } from "@/lib/auth/login-redirect";

const nextOf = (url: string) => new URL(url, "https://app.invalid").searchParams.get("next");

describe("loginPathWithNext", () => {
  it("codifica ruta y query", () => {
    expect(loginPathWithNext("/espacio/tareas")).toBe("/login?next=%2Fespacio%2Ftareas");
    const url = loginPathWithNext("/espacio/tareas?nuevo=1&vista=lista");
    expect(url).toBe("/login?next=%2Fespacio%2Ftareas%3Fnuevo%3D1%26vista%3Dlista");
    expect(nextOf(url)).toBe("/espacio/tareas?nuevo=1&vista=lista");
  });

  it("conserva caracteres raros codificados", () => {
    const url = loginPathWithNext("/espacio/personas?q=%C3%B1and%C3%BA%20%26%23");
    expect(nextOf(url)).toBe("/espacio/personas?q=%C3%B1and%C3%BA%20%26%23");
  });

  it.each(["//evil.com", "/\\evil.com", "/%2F%2Fevil.com", "https://evil.com", "javascript:alert(1)", "", null])(
    "manda %s a /espacio",
    (bad) => {
      expect(loginPathWithNext(bad)).toBe("/login?next=%2Fespacio");
    },
  );
});

describe("requiresSession", () => {
  it("solo /espacio y sus secciones", () => {
    expect(requiresSession("/espacio")).toBe(true);
    expect(requiresSession("/espacio/tareas")).toBe(true);
    expect(requiresSession("/espacios")).toBe(false);
    expect(requiresSession("/login")).toBe(false);
    expect(requiresSession("/")).toBe(false);
  });
});
