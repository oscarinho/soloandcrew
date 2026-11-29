import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./", import.meta.url)) } },
  test: { environment: "node", include: ["tests/**/*.test.ts"],
    // Las pruebas de BD comparten el seed y algunas revocan membresías un instante:
    // en paralelo, un archivo veía la revocación de otro.
    fileParallelism: false,
  },
});
