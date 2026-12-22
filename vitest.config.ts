import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: [
      "scripts/**/*.test.mjs",
      "tool/test/publishing.vitest.ts",
      "apps/**/*.{test,spec}.{ts,tsx}",
      "packages/**/*.{test,spec}.{ts,tsx}",
      "hooks/**/*.spec.ts",
    ],
  },
});
