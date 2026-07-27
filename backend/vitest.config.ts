import { defineConfig } from "vitest/config";
import path from "path";

export default defineConfig({
  test: {
    environment: "node",
    include: ["src/**/*.test.mts"],
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src"),
      "@prisma/client.ts": path.resolve(
        __dirname,
        "prisma/generated/prisma/client.ts",
      ),
    },
  },
});
