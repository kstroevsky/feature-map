import eslint from "@eslint/js";
import tseslint from "typescript-eslint";

export default tseslint.config(
  { ignores: ["**/node_modules/**", "**/dist*/**", "tool/**"] },
  eslint.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: [
      "apps/panel/**/*.{ts,tsx}",
      "apps/server/**/*.ts",
      "packages/**/*.{ts,tsx}",
    ],
    rules: { "@typescript-eslint/consistent-type-imports": "error" },
  },
  {
    files: ["hooks/**/*.ts"],
    // The existing Claude host interface and project metadata are dynamic at this boundary.
    rules: { "@typescript-eslint/no-explicit-any": "off" },
  },
);
