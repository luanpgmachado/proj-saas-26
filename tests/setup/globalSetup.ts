import { execFileSync } from "node:child_process";
import pg from "pg";
import { urlBancoDeTeste } from "./bancoDeTeste";

// Roda uma vez antes de todos os testes: zera o schema do banco de teste e cria
// as tabelas a partir de shared/schema.ts (drizzle-kit push, so no banco de teste).
export default async function setup() {
  const url = urlBancoDeTeste();

  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    await client.query("DROP SCHEMA IF EXISTS public CASCADE");
    await client.query("CREATE SCHEMA public");
  } finally {
    await client.end();
  }

  execFileSync("npx", ["drizzle-kit", "push", "--force"], {
    env: { ...process.env, DATABASE_URL: url, REPLIT_DB_URL: "" },
    stdio: "pipe",
  });
}
