import session from "express-session";
import connectPgSimple from "connect-pg-simple";
import type { Request, Response, NextFunction } from "express";
import { pool } from "./db";
import { storage } from "./storage";
import { verifyAccessToken } from "./accessTokens";

declare module "express-session" {
  interface SessionData {
    userId: number;
  }
}

declare global {
  namespace Express {
    interface Request {
      // Usuario autenticado da requisicao (sessao ou Bearer). Preenchido por requireAuth.
      userId?: number;
    }
  }
}

const isProd = process.env.NODE_ENV === "production";

if (isProd && !process.env.SESSION_SECRET) {
  throw new Error("SESSION_SECRET deve estar definida em producao.");
}

const PgSession = connectPgSimple(session);

export const sessionMiddleware = session({
  store: new PgSession({
    pool,
    tableName: "session",
    createTableIfMissing: true,
  }),
  secret: process.env.SESSION_SECRET || "dev-secret-nao-usar-em-producao",
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    secure: isProd,
    sameSite: "lax",
    maxAge: 1000 * 60 * 60 * 24 * 30,
  },
});

// Resolve o usuario da requisicao, uma vez.
// - Com `Authorization`, so o Bearer vale: token ausente, invalido ou expirado = nao autenticado
//   (o cliente chama /api/auth/mobile/refresh). O cookie nao e usado como reserva.
// - Sem `Authorization`, vale o cookie de sessao do web, como antes.
export function authenticate(req: Request): number | null {
  if (req.userId) return req.userId;
  const header = req.headers.authorization;
  if (header !== undefined) {
    const match = /^Bearer\s+(\S+)\s*$/i.exec(header);
    const userId = match ? verifyAccessToken(match[1]) : null;
    if (userId) req.userId = userId;
    return userId;
  }
  if (req.session?.userId) {
    req.userId = req.session.userId;
    return req.userId;
  }
  return null;
}

export function requireAuth(req: Request, res: Response, next: NextFunction) {
  if (!authenticate(req)) {
    return res.status(401).json({ error: "Não autenticado" });
  }
  next();
}

export async function requireAdmin(req: Request, res: Response, next: NextFunction) {
  const userId = authenticate(req);
  if (!userId) {
    return res.status(401).json({ error: "Não autenticado" });
  }
  try {
    const user = await storage.getUserById(userId);
    if (!user?.isAdmin) {
      return res.status(403).json({ error: "Acesso restrito a administradores" });
    }
    next();
  } catch (err) {
    next(err);
  }
}
