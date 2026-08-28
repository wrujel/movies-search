import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "jsdom",
    include: ["app/**/*.test.{js,jsx}"],
    coverage: {
      provider: "v8",
      include: ["app/**/*.{js,jsx}"],
      exclude: ["app/**/*.test.{js,jsx}"],
      reporter: ["text", "json-summary", "lcov"],
      thresholds: {
        lines: 100,
        functions: 100,
        branches: 100,
        statements: 100,
      },
    },
  },
});
