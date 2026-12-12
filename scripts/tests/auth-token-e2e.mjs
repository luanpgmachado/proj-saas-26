// Teste ponta a ponta da DEV-436 (login por token) contra API LOCAL com banco DESCARTAVEL.
// Nunca rodar contra producao: o script cria e apaga dados (usuarios, tokens) direto no banco.
// Pre-requisitos: banco descartavel com o schema + scripts/migrations/v2.0.0/02_refresh_tokens.sql,
// usuarios admin@teste.local (senha-teste-1, isAdmin, id 1) e membro@teste.local (senha-teste-2, id 2),
// API rodando com o mesmo SESSION_SECRET de TEST_SESSION_SECRET.
// Uso: API_BASE=http://127.0.0.1:3999/api TEST_DATABASE_URL=postgres://... TEST_SESSION_SECRET=... node scripts/tests/auth-token-e2e.mjs
import { execSync } from "node:child_process";
import crypto from "node:crypto";

const BASE = process.env.API_BASE || "http://127.0.0.1:3999/api";
const DB = process.env.TEST_DATABASE_URL;
const SEGREDO = process.env.TEST_SESSION_SECRET;
if (!DB || !SEGREDO) {
  console.error("Defina TEST_DATABASE_URL (banco descartavel) e TEST_SESSION_SECRET.");
  process.exit(2);
}
const PSQL = `psql "${DB}" -tA -c`;
let falhas = 0;
const ok = (cond, nome) => { console.log(`${cond ? "PASS" : "FAIL"} ${nome}`); if (!cond) falhas++; };
const sql = (q) => execSync(`${PSQL} "${q}"`).toString().trim();

async function call(method, path, { body, token, cookie, headers = {} } = {}) {
  const h = { ...headers };
  if (body !== undefined) h["Content-Type"] = "application/json";
  if (token) h["Authorization"] = `Bearer ${token}`;
  if (cookie) h["Cookie"] = cookie;
  const r = await fetch(BASE + path, { method, headers: h, body: body !== undefined ? JSON.stringify(body) : undefined });
  let json = null;
  try { json = await r.json(); } catch {}
  return { status: r.status, json, headers: r.headers };
}

// 1) Web por cookie continua igual
const web = await call("POST", "/auth/login", { body: { email: "admin@teste.local", senha: "senha-teste-1" } });
const cookie = (web.headers.get("set-cookie") || "").split(";")[0];
ok(web.status === 200 && cookie.startsWith("connect.sid="), "web: login por cookie 200 e cookie emitido");
ok(JSON.stringify(Object.keys(web.json).sort()) === JSON.stringify(["email", "id", "isAdmin", "name"]), "web: resposta do login sem mudanca");
ok((await call("GET", "/auth/me", { cookie })).status === 200, "web: /auth/me com cookie 200");
ok((await call("GET", "/categories", { cookie })).status === 200, "web: rota protegida com cookie 200");
ok((await call("GET", "/admin/users", { cookie })).status === 200, "web: rota admin com cookie 200");
ok((await call("GET", "/categories")).status === 401, "sem credencial 401");

// 2) Login por token
ok((await call("POST", "/auth/mobile/login", { body: { email: "admin@teste.local" } })).status === 400, "mobile/login sem senha 400");
ok((await call("POST", "/auth/mobile/login", { body: { email: "admin@teste.local", senha: "errada" } })).status === 401, "mobile/login senha errada 401");
const login = await call("POST", "/auth/mobile/login", { body: { email: "ADMIN@teste.local ", senha: "senha-teste-1", deviceName: "iPhone de teste\n" } });
ok(login.status === 200, "mobile/login 200");
const par = login.json;
ok(par && par.accessToken && par.refreshToken && par.accessTokenExpiresAt && par.refreshTokenExpiresAt && par.user?.id === 1, "mobile/login devolve TokenPair completo");
ok(!login.headers.get("set-cookie"), "mobile/login nao cria cookie de sessao");
ok(login.headers.get("cache-control") === "no-store", "mobile/login com Cache-Control no-store");
const ttlAccess = (new Date(par.accessTokenExpiresAt) - Date.now()) / 60000;
const ttlRefresh = (new Date(par.refreshTokenExpiresAt) - Date.now()) / 86400000;
ok(ttlAccess > 14 && ttlAccess <= 15, `access expira em ~15 min (${ttlAccess.toFixed(1)})`);
ok(ttlRefresh > 29.9 && ttlRefresh <= 30, `refresh expira em ~30 dias (${ttlRefresh.toFixed(2)})`);
const hashGuardado = crypto.createHash("sha256").update(par.refreshToken).digest("hex");
ok(sql(`select count(*) from refresh_tokens where token_hash='${hashGuardado}'`) === "1", "banco guarda o hash do refresh");
ok(sql(`select count(*) from refresh_tokens where token_hash='${par.refreshToken}'`) === "0", "banco nao guarda o refresh cru");
ok(sql(`select device_name from refresh_tokens where token_hash='${hashGuardado}'`) === "iPhone de teste", "deviceName limpo e gravado");

// 3) Bearer nas rotas protegidas
ok((await call("GET", "/auth/me", { token: par.accessToken })).status === 200, "bearer: /auth/me 200");
ok((await call("GET", "/categories", { token: par.accessToken })).status === 200, "bearer: rota protegida 200");
ok((await call("GET", "/admin/users", { token: par.accessToken })).status === 200, "bearer: rota admin (admin) 200");
const del = await call("DELETE", "/admin/users/1", { token: par.accessToken });
ok(del.status === 400, "bearer: req.userId usado na trava de excluir a si mesmo");
const partes = par.accessToken.split(".");
const adulterado = [partes[0], Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(partes[1], "base64url")), sub: "2" })).toString("base64url"), partes[2]].join(".");
ok((await call("GET", "/categories", { token: adulterado })).status === 401, "bearer adulterado 401");
ok((await call("GET", "/categories", { token: "lixo" })).status === 401, "bearer invalido 401");
ok((await call("GET", "/categories", { token: "lixo", cookie })).status === 401, "bearer invalido nao cai para o cookie");
ok((await call("GET", "/categories", { headers: { Authorization: "Basic abc" }, cookie })).status === 401, "Authorization nao-Bearer 401");
const expirado = execSync(`SESSION_SECRET=${SEGREDO} npx tsx -e 'import("./server/accessTokens.ts").then(m=>process.stdout.write(m.createAccessToken(1, Date.now()-16*60*1000).token))'`).toString().trim();
ok((await call("GET", "/categories", { token: expirado })).status === 401, "access expirado 401");
const outroSegredo = execSync(`SESSION_SECRET=outro-segredo-0123456789abcdef0123 npx tsx -e 'import("./server/accessTokens.ts").then(m=>process.stdout.write(m.createAccessToken(1).token))'`).toString().trim();
ok((await call("GET", "/categories", { token: outroSegredo })).status === 401, "access assinado com outro segredo 401");

// membro nao e admin por Bearer
const mLogin = await call("POST", "/auth/mobile/login", { body: { email: "membro@teste.local", senha: "senha-teste-2" } });
ok((await call("GET", "/admin/users", { token: mLogin.json.accessToken })).status === 403, "bearer: rota admin (membro) 403");

// 4) Refresh rotativo e reuso
ok((await call("POST", "/auth/mobile/refresh", { body: {} })).status === 400, "refresh sem token 400");
ok((await call("POST", "/auth/mobile/refresh", { body: { refreshToken: "nao-existe" } })).status === 401, "refresh desconhecido 401");
const r1 = await call("POST", "/auth/mobile/refresh", { body: { refreshToken: par.refreshToken } });
ok(r1.status === 200 && r1.json.refreshToken !== par.refreshToken && r1.json.user?.id === 1, "refresh 200 devolve par novo");
ok((await call("GET", "/categories", { token: r1.json.accessToken })).status === 200, "access novo funciona");
// segundo dispositivo, familia separada
const d2 = await call("POST", "/auth/mobile/login", { body: { email: "admin@teste.local", senha: "senha-teste-1", deviceName: "Notebook" } });
const reuso = await call("POST", "/auth/mobile/refresh", { body: { refreshToken: par.refreshToken } });
ok(reuso.status === 401, "reuso do refresh antigo 401");
ok((await call("POST", "/auth/mobile/refresh", { body: { refreshToken: r1.json.refreshToken } })).status === 401, "reuso revogou o refresh atual da familia");
const d2r = await call("POST", "/auth/mobile/refresh", { body: { refreshToken: d2.json.refreshToken } });
ok(d2r.status === 200, "outro dispositivo nao e afetado");
ok(!JSON.stringify(reuso.json).includes(par.refreshToken), "erro nao ecoa o token");

// 5) Concorrencia: duas chamadas com o mesmo refresh
const [c1, c2] = await Promise.all([
  call("POST", "/auth/mobile/refresh", { body: { refreshToken: d2r.json.refreshToken } }),
  call("POST", "/auth/mobile/refresh", { body: { refreshToken: d2r.json.refreshToken } }),
]);
ok([c1.status, c2.status].sort().join(",") === "200,401", `refresh concorrente: so um vence (${c1.status},${c2.status})`);
const vencedor = c1.status === 200 ? c1 : c2;
ok((await call("POST", "/auth/mobile/refresh", { body: { refreshToken: vencedor.json.refreshToken } })).status === 401, "corrida tratada como reuso e familia revogada");

// 6) Logout
const d3 = await call("POST", "/auth/mobile/login", { body: { email: "admin@teste.local", senha: "senha-teste-1" } });
ok((await call("POST", "/auth/mobile/logout", { body: {} })).status === 400, "logout sem token 400");
ok((await call("POST", "/auth/mobile/logout", { body: { refreshToken: d3.json.refreshToken } })).status === 200, "logout 200");
ok((await call("POST", "/auth/mobile/logout", { body: { refreshToken: d3.json.refreshToken } })).status === 200, "logout idempotente");
ok((await call("POST", "/auth/mobile/refresh", { body: { refreshToken: d3.json.refreshToken } })).status === 401, "refresh depois do logout 401");
ok((await call("GET", "/auth/me", { cookie })).status === 200, "sessao web intacta apos logout por token");

// 7) Refresh expirado
const d4 = await call("POST", "/auth/mobile/login", { body: { email: "admin@teste.local", senha: "senha-teste-1" } });
const h4 = crypto.createHash("sha256").update(d4.json.refreshToken).digest("hex");
sql(`update refresh_tokens set expires_at = now() - interval '1 minute' where token_hash='${h4}'`);
ok((await call("POST", "/auth/mobile/refresh", { body: { refreshToken: d4.json.refreshToken } })).status === 401, "refresh expirado 401");

// 8) Reset de senha revoga refresh tokens
const m2 = await call("POST", "/auth/mobile/login", { body: { email: "membro@teste.local", senha: "senha-teste-2" } });
const resetRaw = crypto.randomBytes(32).toString("hex");
const resetHash = crypto.createHash("sha256").update(resetRaw).digest("hex");
sql(`insert into tokens(email, token_hash, type, user_id, expires_at) values ('membro@teste.local','${resetHash}','reset',2, now() + interval '1 hour')`);
ok((await call("POST", `/auth/reset-password/${resetRaw}`, { body: { senha: "senha-teste-2" } })).status === 200, "reset de senha 200");
ok((await call("POST", "/auth/mobile/refresh", { body: { refreshToken: m2.json.refreshToken } })).status === 401, "reset revogou refresh do usuario");

// 9) Exclusao do usuario remove refresh (cascade)
const m3 = await call("POST", "/auth/mobile/login", { body: { email: "membro@teste.local", senha: "senha-teste-2" } });
ok((await call("DELETE", "/admin/users/2", { token: d2r.json.accessToken })).status !== 500, "admin exclui membro por bearer");
ok(sql("select count(*) from refresh_tokens where user_id=2") === "0", "refresh do usuario excluido removidos");
ok((await call("POST", "/auth/mobile/refresh", { body: { refreshToken: m3.json.refreshToken } })).status === 401, "refresh de usuario excluido 401");

// 10) Rate limit compartilhado com o login web (5 falhas / 15 min por IP)
let ultimo;
for (let i = 0; i < 6; i++) ultimo = await call("POST", "/auth/mobile/login", { body: { email: "x@teste.local", senha: "errada" } });
ok(ultimo.status === 429, `rate limit no login por token (${ultimo.status})`);

console.log(falhas === 0 ? "\nTUDO OK" : `\n${falhas} FALHA(S)`);
process.exit(falhas ? 1 : 0);
