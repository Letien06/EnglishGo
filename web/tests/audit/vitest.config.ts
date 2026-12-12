import { defineConfig } from "vitest/config";
import base from "../../vitest.config";

// Run the open learning audit separately from the regular unit suite.
export default defineConfig({
  ...base,
  test: { ...base.test, include: ["tests/audit/**/*.test.{ts,tsx}"] },
});
