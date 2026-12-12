import crypto from "crypto";

// DEV-436: access token curto do login por token (PWA e app).
// Formato JWT HS256 (header.payload.assinatura em base64url), assinado com HMAC-SHA256.
// Nao e guardado no banco: vale ate expirar. Trocar o segredo invalida todos os access tokens.

export const ACCESS_TOKEN_TTL_MS = 15 * 60 * 1000;

const ISSUER = "financa-familiar";
const MIN_SECRET_LENGTH = 32;
const isProd = process.env.NODE_ENV === "production";

function resolveSecret(): Buffer {
  const proprio = process.env.ACCESS_TOKEN_SECRET;
  if (proprio) {
    if (proprio.length < MIN_SECRET_LENGTH) {
      throw new Error(`ACCESS_TOKEN_SECRET deve ter pelo menos ${MIN_SECRET_LENGTH} caracteres.`);
    }
    return Buffer.from(proprio, "utf8");
  }
  // Sem segredo proprio: deriva um a partir do SESSION_SECRET com rotulo fixo,
  // para nunca usar a mesma chave crua em dois papeis.
  const base = process.env.SESSION_SECRET;
  if (!base && isProd) {
    throw new Error("ACCESS_TOKEN_SECRET ou SESSION_SECRET deve estar definida em producao.");
  }
  return crypto
    .createHmac("sha256", base || "dev-secret-nao-usar-em-producao")
    .update("financa-familiar:access-token:v1")
    .digest();
}

const SECRET = resolveSecret();

function base64url(input: Buffer | string): string {
  return Buffer.from(input).toString("base64url");
}

function sign(data: string): Buffer {
  return crypto.createHmac("sha256", SECRET).update(data).digest();
}

const HEADER = base64url(JSON.stringify({ alg: "HS256", typ: "JWT" }));

export function createAccessToken(userId: number, now = Date.now()): { token: string; expiresAt: Date } {
  const iat = Math.floor(now / 1000);
  const exp = Math.floor((now + ACCESS_TOKEN_TTL_MS) / 1000);
  const payload = base64url(JSON.stringify({ iss: ISSUER, sub: String(userId), typ: "access", iat, exp }));
  const assinatura = base64url(sign(`${HEADER}.${payload}`));
  return { token: `${HEADER}.${payload}.${assinatura}`, expiresAt: new Date(exp * 1000) };
}

// Devolve o userId do token, ou null se o token for invalido, adulterado ou expirado.
export function verifyAccessToken(token: string, now = Date.now()): number | null {
  const partes = token.split(".");
  if (partes.length !== 3) return null;
  const [header, payload, assinatura] = partes;
  if (header !== HEADER) return null;

  let recebida: Buffer;
  try {
    recebida = Buffer.from(assinatura, "base64url");
  } catch {
    return null;
  }
  const esperada = sign(`${header}.${payload}`);
  if (recebida.length !== esperada.length || !crypto.timingSafeEqual(recebida, esperada)) {
    return null;
  }

  let dados: any;
  try {
    dados = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
  } catch {
    return null;
  }
  if (!dados || dados.iss !== ISSUER || dados.typ !== "access") return null;
  if (typeof dados.exp !== "number" || dados.exp * 1000 <= now) return null;
  const userId = Number(dados.sub);
  if (!Number.isInteger(userId) || userId <= 0) return null;
  return userId;
}
