import eslint from "@eslint/js";
import tseslint from "typescript-eslint";

export default tseslint.config(
  { ignores: ["**/node_modules/**", "**/dist*/**", "tool/**", "hooks/**"] },
  eslint.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ["apps/panel/**/*.{ts,tsx}", "packages/**/*.{ts,tsx}"],
    rules: { "@typescript-eslint/consistent-type-imports": "error" },
  },
);
