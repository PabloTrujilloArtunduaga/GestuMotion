import js from "@eslint/js";
import globals from "globals";
import tseslint from "typescript-eslint";

const BOUNDARY_MESSAGE =
  "Architecture boundary: keep imports inside the allowed layer (see docs/FRONTEND_ARCHITECTURE.md).";

export default tseslint.config(
  {
    ignores: ["dist", "public", "node_modules", "scripts", ".agents", "test-results"],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ["**/*.{ts,tsx}"],
    languageOptions: {
      globals: { ...globals.browser, ...globals.worker },
    },
    rules: {
      "@typescript-eslint/consistent-type-imports": ["warn", { prefer: "type-imports" }],
    },
  },
  {
    // gesture/ is pure TypeScript: no React, 3D, MediaPipe, state libs, or DOM globals.
    files: ["src/gesture/**/*.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            { group: ["react", "react-dom", "react/*", "three", "@react-three/*", "@mediapipe/*", "zustand"], message: BOUNDARY_MESSAGE },
            { group: ["**/vision/*", "**/experiences/*", "**/app/*", "**/components/*", "**/camera/*"], message: BOUNDARY_MESSAGE },
          ],
        },
      ],
      "no-restricted-globals": ["error", "window", "document", "navigator", "requestAnimationFrame", "localStorage", "Image", "HTMLCanvasElement"],
    },
  },
  {
    // interaction/ must not depend on vision, experiences, or React.
    files: ["src/interaction/**/*.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            { group: ["react", "react-dom", "react/*", "@mediapipe/*", "three", "@react-three/*"], message: BOUNDARY_MESSAGE },
            { group: ["**/vision/*", "**/experiences/*"], message: BOUNDARY_MESSAGE },
          ],
        },
      ],
    },
  },
  {
    // experiences never talk to MediaPipe or the vision worker directly.
    files: ["src/experiences/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            { group: ["@mediapipe/*", "**/vision/*"], message: BOUNDARY_MESSAGE },
          ],
        },
      ],
    },
  },
);
