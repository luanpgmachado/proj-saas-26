// =============================================================================
// smoke_dados.mjs  (DEV-439, ensaio da migracao v2.0.0)
//
// Entra com cada usuario na API e tira uma "impressao digital" do que ele ve:
// para cada rota de leitura, a quantidade de itens e um hash do conteudo.
// Rode antes da migracao (app v1 sobre o banco v1) e depois (app v2 sobre o
// banco migrado) e compare: os dois usuarios tem que ver os mesmos dados.
// O campo workspaceId (novo na v2) e ignorado no hash.
//
// So leitura. Senhas vem de variavel de ambiente, nunca de arquivo:
//   APP_URL=http://localhost:3001 \
//   ENSAIO_USUARIOS="pessoa1@exemplo.com:senha1,pessoa2@exemplo.com:senha2" \
//   node scripts/db/ensaio/smoke_dados.mjs > impressao.json
//
// Opcional: ENSAIO_MESES="2026-11,2026-12" e ENSAIO_ANOS="2025,2026".
// Use contra a app local apontada para a copia. Em producao, so o login e a
// conferencia visual descritos no roteiro (docs/MIGRACAO_V2_PRODUCAO.md).
// =============================================================================
import { createHash } from "node:crypto";

const base = (process.env.APP_URL || "http://localhost:3001").replace(/\/$/, "");
const usuarios = (process.env.ENSAIO_USUARIOS || "")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean)
  .map((s) => {
    const i = s.indexOf(":");
    return { email: s.slice(0, i), senha: s.slice(i + 1) };
  });
const meses = (process.env.ENSAIO_MESES || "2026-11,2026-12").split(",").map((s) => s.trim());
const anos = (process.env.ENSAIO_ANOS || "2025,2026").split(",").map((s) => s.trim());

if (usuarios.length === 0) {
  console.error("Defina ENSAIO_USUARIOS=\"email:senha,email:senha\".");
  process.exit(2);
}

function semWorkspace(v) {
  if (Array.isArray(v)) return v.map(semWorkspace);
  if (v && typeof v === "object") {
    const out = {};
    for (const k of Object.keys(v).sort()) {
      if (k === "workspaceId") continue;
      out[k] = semWorkspace(v[k]);
    }
    return out;
  }
  return v;
}

function impressao(json) {
  const limpo = semWorkspace(json);
  const itens = Array.isArray(limpo) ? limpo.length : null;
  const hash = createHash("sha256").update(JSON.stringify(limpo)).digest("hex").slice(0, 16);
  return { itens, hash };
}

const rotas = [
  "/api/categories",
  "/api/payment-methods",
  "/api/recurrences",
  "/api/goals",
  "/api/reserve",
  "/api/reserve/contributions",
  "/api/investments",
  ...meses.flatMap((m) => [`/api/months/${m}/summary`, `/api/months/${m}/categories`, `/api/months/${m}/transactions`]),
  ...anos.map((a) => `/api/years/${a}/summary`),
];

const resultado = {};
let erro = false;

for (const u of usuarios) {
  const login = await fetch(`${base}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: u.email, senha: u.senha }),
  });
  if (!login.ok) {
    console.error(`Login falhou para ${u.email}: HTTP ${login.status}`);
    erro = true;
    continue;
  }
  const cookie = (login.headers.getSetCookie?.() || [login.headers.get("set-cookie")])
    .filter(Boolean)
    .map((c) => c.split(";")[0])
    .join("; ");
  const me = await (await fetch(`${base}/api/auth/me`, { headers: { cookie } })).json();
  const visto = { nome: me?.user?.name ?? me?.name ?? null };
  for (const r of rotas) {
    const resp = await fetch(`${base}${r}`, { headers: { cookie } });
    if (!resp.ok) {
      visto[r] = { erro: `HTTP ${resp.status}` };
      erro = true;
      continue;
    }
    visto[r] = impressao(await resp.json());
  }
  await fetch(`${base}/api/auth/logout`, { method: "POST", headers: { cookie } });
  resultado[u.email] = visto;
}

console.log(JSON.stringify(resultado, null, 2));
process.exit(erro ? 1 : 0);
