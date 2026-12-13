import { defineConfig } from "vitest/config";
import path from "path";

// Testes de integracao da API (DEV-438). Rodam contra o banco indicado em
// TEST_DATABASE_URL (validado em tests/setup/bancoDeTeste.ts); DATABASE_URL e
// REPLIT_DB_URL do ambiente sao sobrescritas para os testes nunca usarem outro banco.
const urlTeste = process.env.TEST_DATABASE_URL ?? "";

export default defineConfig({
  resolve: {
    alias: {
      "@shared": path.resolve(__dirname, "shared"),
    },
  },
  test: {
    root: __dirname,
    include: ["tests/**/*.test.ts"],
    environment: "node",
    globalSetup: ["tests/setup/globalSetup.ts"],
    // Um banco so para todos os arquivos: roda um arquivo por vez.
    fileParallelism: false,
    testTimeout: 20000,
    hookTimeout: 60000,
    env: {
      NODE_ENV: "test",
      DATABASE_URL: urlTeste,
      REPLIT_DB_URL: "",
      SESSION_SECRET: "segredo-so-para-testes",
    },
  },
});
