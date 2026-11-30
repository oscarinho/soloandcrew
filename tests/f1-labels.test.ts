// F1 — etiquetas de Aprobaciones y quién ve los botones de decidir.
import { describe, expect, it } from "vitest";
import { actorLabel, proposalTypeLabel, resourceTypeLabel } from "@/lib/approvals/labels";
import { canDecide } from "@/lib/approvals/can-decide";

describe("proposalTypeLabel", () => {
  it("tipos conocidos en español", () => {
    expect(proposalTypeLabel("content")).toBe("Contenido");
    expect(proposalTypeLabel("pricing")).toBe("Precios");
    expect(proposalTypeLabel("brand")).toBe("Marca");
    expect(proposalTypeLabel("Content")).toBe("Contenido");
  });

  it("desconocido: primera letra en mayúscula", () => {
    expect(proposalTypeLabel("invoice")).toBe("Invoice");
  });

  it("desconocido con . y _ como espacios", () => {
    expect(proposalTypeLabel("task.bulk_update")).toBe("Task bulk update");
    expect(proposalTypeLabel("_x__y.")).toBe("X y");
  });
});

describe("resourceTypeLabel / actorLabel", () => {
  it("recursos", () => {
    expect(resourceTypeLabel("client")).toBe("Cliente");
    expect(resourceTypeLabel("project")).toBe("Proyecto");
  });
  it("actores", () => {
    expect(actorLabel("person")).toBe("Persona");
    expect(actorLabel("agent")).toBe("Agente");
  });
});

describe("canDecide", () => {
  it("owner sí, también lo propio", () => {
    expect(canDecide({ role: "owner", delegatedTypes: [], proposalType: "pricing" })).toBe(true);
    expect(canDecide({ role: "owner", delegatedTypes: [], proposalType: "pricing", isOwnProposal: true })).toBe(true);
  });
  it("viewer no", () => {
    expect(canDecide({ role: "viewer", delegatedTypes: ["content"], proposalType: "content" })).toBe(false);
  });
  it("employee con delegación del tipo sí; sin ella o propia no", () => {
    expect(canDecide({ role: "employee", delegatedTypes: ["content"], proposalType: "content" })).toBe(true);
    expect(canDecide({ role: "employee", delegatedTypes: ["content"], proposalType: "pricing" })).toBe(false);
    expect(
      canDecide({ role: "employee", delegatedTypes: ["content"], proposalType: "content", isOwnProposal: true }),
    ).toBe(false);
  });
  it("contractor sin delegación no; sin membresía no", () => {
    expect(canDecide({ role: "contractor", delegatedTypes: [], proposalType: "content" })).toBe(false);
    expect(canDecide({ role: "contractor", delegatedTypes: ["content"], proposalType: "content" })).toBe(false);
    expect(canDecide({ role: null, delegatedTypes: [], proposalType: "content" })).toBe(false);
  });
});
