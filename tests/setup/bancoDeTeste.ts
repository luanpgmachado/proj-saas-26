// Guarda do banco de teste (DEV-438). `npm test` so roda contra um banco
// separado, indicado em TEST_DATABASE_URL, cujo nome contenha "test". Nunca usa
// DATABASE_URL nem REPLIT_DB_URL, para nao tocar o banco de desenvolvimento ou
// de producao (docs/canonicos/RUNBOOK.md).

export function urlBancoDeTeste(): string {
  const url = process.env.TEST_DATABASE_URL;
  if (!url) {
    throw new Error(
      "Defina TEST_DATABASE_URL com um banco Postgres descartavel cujo nome contenha \"test\" " +
        "(ex: postgres://postgres@localhost:5432/financa_test). Veja docs/USAGE.md, secao Testes automatizados.",
    );
  }
  if (process.env.NODE_ENV === "production") {
    throw new Error("npm test recusa rodar com NODE_ENV=production.");
  }

  let nomeBanco: string;
  try {
    nomeBanco = decodeURIComponent(new URL(url).pathname.replace(/^\//, ""));
  } catch {
    throw new Error("TEST_DATABASE_URL invalida.");
  }
  if (!/test/i.test(nomeBanco)) {
    throw new Error(
      `O banco de teste precisa ter "test" no nome (recebido: "${nomeBanco}"). ` +
        "Os testes apagam e recriam todas as tabelas.",
    );
  }
  // No processo principal, DATABASE_URL/REPLIT_DB_URL ainda sao as do ambiente de
  // quem roda: recusa se forem o mesmo banco (o banco de dev seria apagado). Nos
  // workers, o vitest.config.ts ja trocou DATABASE_URL pela URL de teste.
  for (const nome of ["DATABASE_URL", "REPLIT_DB_URL"] as const) {
    const outra = process.env[nome];
    if (outra && outra === url && process.env.VITEST_WORKER_ID === undefined) {
      throw new Error(`TEST_DATABASE_URL nao pode ser igual a ${nome}: use um banco so para testes.`);
    }
  }
  return url;
}
