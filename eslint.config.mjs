import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { FlatCompat } from "@eslint/eslintrc";

const compat = new FlatCompat({ baseDirectory: dirname(fileURLToPath(import.meta.url)) });

const eslintConfig = [
  {
    ignores: [
      "node_modules/**",
      ".next/**",
      "next-env.d.ts",
      "mobile_app/**",
      "storage/**",
      "docs/**",
      "deploy/**",
      "prisma/manual-imports/**",
      "e2e/support/*.cjs",
      "e2e/.results/**",
      "scripts/add-users/**",
      "scripts/task-report/**",
      "ecosystem.config.js",
      "*.html"
    ]
  },
  ...compat.extends("next/core-web-vitals", "next/typescript"),
  {
    rules: {
      // ตัวแปรขึ้นต้นด้วย _ = ตั้งใจไม่ใช้ (เช่น แยก field ออกจาก object ก่อนส่งต่อ)
      "@typescript-eslint/no-unused-vars": [
        "warn",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_", destructuredArrayIgnorePattern: "^_" }
      ]
    }
  }
];

export default eslintConfig;
