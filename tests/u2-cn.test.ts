import { expect, it } from "vitest";
import { cn } from "@/lib/cn";

it("une clases condicionales y conserva la utilidad posterior de cada grupo", () => {
  expect(cn("px-2 text-sm", false && "hidden", { "font-medium": true }, ["px-4", "hover:px-3"]))
    .toBe("text-sm font-medium px-4 hover:px-3");
});
