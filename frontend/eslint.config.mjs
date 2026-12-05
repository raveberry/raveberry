import js from "@eslint/js";
import tseslint from "typescript-eslint";
import eslintConfigPrettier from "eslint-config-prettier/flat";
import { defineConfig } from "eslint/config";

export default defineConfig([
  {
    files: ["ts/**/*.ts", "*.mts"],
    extends: [
      js.configs.recommended,
      tseslint.configs.strict,
      tseslint.configs.stylistic,
      eslintConfigPrettier,
    ],
  },
  {
    files: ["*.js"],
    languageOptions: {
      sourceType: "commonjs",
    },
    extends: [js.configs.recommended, eslintConfigPrettier],
  },
]);
