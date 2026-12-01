import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["packages/*/src/**/*.test.ts", "chains/*/*/src/**/*.test.ts"],
  },
});
