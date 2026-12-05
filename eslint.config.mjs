import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Local CommonJS build used only by scripts/ai/check_lesson_analyzer.cjs.
    ".check-build/**",
    // Third-party in-memory Postgres used only by the local verification scripts.
    "scripts/verify/vendor/**",
  ]),
]);

export default eslintConfig;
