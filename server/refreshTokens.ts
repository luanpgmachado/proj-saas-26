import crypto from "crypto";
import { and, eq, isNull } from "drizzle-orm";
import { db } from "./db";
import { refreshTokens } from "@shared/schema";
import { generateToken, hashToken } from "./tokens";

// DEV-436: refresh token rotativo do login por token (PWA e app).
// - O valor cru vai uma vez ao cliente; o banco guarda so o hash sha-256.
// - Cada refresh revoga o token usado e emite outro na mesma familia (um dispositivo = uma familia).
// - Reuso de um token ja revogado revoga a familia inteira (sinal de roubo).
// - Validade de 30 dias desde a emissao, renovada a cada rotacao.

export const REFRESH_TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const DEVICE_NAME_MAX = 100;

export interface IssuedRefreshToken {
  refreshToken: string;
  expiresAt: Date;
}

export type RotateResult =
  | ({ ok: true; userId: number } & IssuedRefreshToken)
  | { ok: false; reason: "invalid" | "expired" | "reused" };

export function normalizeDeviceName(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const limpo = value.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, DEVICE_NAME_MAX);
  return limpo.length > 0 ? limpo : null;
}

type Executor = Pick<typeof db, "insert">;

async function insertToken(
  executor: Executor,
  userId: number,
  familyId: string,
  deviceName: string | null,
): Promise<IssuedRefreshToken> {
  const refreshToken = generateToken();
  const expiresAt = new Date(Date.now() + REFRESH_TOKEN_TTL_MS);
  await executor.insert(refreshTokens).values({
    userId,
    tokenHash: hashToken(refreshToken),
    familyId,
    deviceName,
    expiresAt,
  });
  return { refreshToken, expiresAt };
}

// Login por token: abre uma familia nova para o dispositivo.
export async function issueRefreshToken(userId: number, deviceName: string | null): Promise<IssuedRefreshToken> {
  return insertToken(db, userId, crypto.randomUUID(), deviceName);
}

export async function rotateRefreshToken(rawToken: string): Promise<RotateResult> {
  const tokenHash = hashToken(rawToken);
  const agora = new Date();

  // Revoga o token usado de forma atomica: so uma requisicao concorrente consegue.
  const rotacao = await db.transaction(async (tx) => {
    const [usado] = await tx
      .update(refreshTokens)
      .set({ revokedAt: agora, lastUsedAt: agora })
      .where(and(eq(refreshTokens.tokenHash, tokenHash), isNull(refreshTokens.revokedAt)))
      .returning();
    if (!usado) return null;
    if (usado.expiresAt.getTime() <= agora.getTime()) {
      return { expirado: true as const };
    }
    const novo = await insertToken(tx, usado.userId, usado.familyId, usado.deviceName);
    return { expirado: false as const, userId: usado.userId, ...novo };
  });

  if (rotacao && !rotacao.expirado) {
    return { ok: true, userId: rotacao.userId, refreshToken: rotacao.refreshToken, expiresAt: rotacao.expiresAt };
  }
  if (rotacao?.expirado) return { ok: false, reason: "expired" };

  const [existente] = await db.select().from(refreshTokens).where(eq(refreshTokens.tokenHash, tokenHash));
  if (!existente) return { ok: false, reason: "invalid" };

  // Token conhecido e ja revogado: reuso. Revoga tudo o que ainda vale nessa familia.
  await db
    .update(refreshTokens)
    .set({ revokedAt: agora })
    .where(and(eq(refreshTokens.familyId, existente.familyId), isNull(refreshTokens.revokedAt)));
  return { ok: false, reason: "reused" };
}

// Logout por token: revoga o refresh token daquele dispositivo. Idempotente.
export async function revokeRefreshToken(rawToken: string): Promise<void> {
  await db
    .update(refreshTokens)
    .set({ revokedAt: new Date() })
    .where(and(eq(refreshTokens.tokenHash, hashToken(rawToken)), isNull(refreshTokens.revokedAt)));
}

// Troca de senha, bloqueio, exclusao: revoga todos os dispositivos do usuario.
export async function revokeAllRefreshTokensForUser(userId: number): Promise<void> {
  await db
    .update(refreshTokens)
    .set({ revokedAt: new Date() })
    .where(and(eq(refreshTokens.userId, userId), isNull(refreshTokens.revokedAt)));
}
