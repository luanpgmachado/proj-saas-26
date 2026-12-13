import session from "express-session";
import connectPgSimple from "connect-pg-simple";
import type { Request, Response, NextFunction } from "express";
import { pool } from "./db";
import { storage } from "./storage";
import { verifyAccessToken } from "./accessTokens";
import type { User } from "@shared/schema";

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
      // Registro do usuario autenticado, lido uma vez por requisicao em requireAuth.
      authUser?: User;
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

// Usuario bloqueado perde acesso na hora (DEV-445): a sessao ou o access token que ele
// ja tinha deixa de valer na requisicao seguinte, sem esperar expirar.
export const ERRO_BLOQUEADO = { error: "Acesso bloqueado. Fale com o administrador." };

export function estaBloqueado(user: Pick<User, "status">): boolean {
  return user.status === "blocked";
}

// Autentica e confere o usuario no banco: excluido = 401, bloqueado = 403.
export async function requireAuth(req: Request, res: Response, next: NextFunction) {
  const userId = authenticate(req);
  if (!userId) {
    return res.status(401).json({ error: "Não autenticado" });
  }
  try {
    if (!req.authUser) {
      const user = await storage.getUserById(userId);
      if (!user) return res.status(401).json({ error: "Não autenticado" });
      req.authUser = user;
    }
    if (estaBloqueado(req.authUser)) {
      return res.status(403).json(ERRO_BLOQUEADO);
    }
    next();
  } catch (err) {
    next(err);
  }
}

// ---- Permissoes (DEV-443) ----
// O usuario recebe permissoes so pelos grupos a que pertence no workspace dele
// (catalogo em shared/permissoes.ts). `isAdmin` e admin da plataforma: so ele convida
// para um workspace novo; nao da permissao por si. Rodam depois de requireAuth e de
// resolverWorkspace (server/workspace.ts).

export const ERRO_SEM_PERMISSAO = { error: "Você não tem permissão para esta ação." };

declare global {
  namespace Express {
    interface Request {
      // Permissoes efetivas no workspace, lidas uma vez por requisicao.
      permissoes?: string[];
    }
  }
}

export async function permissoesDaRequisicao(req: Request): Promise<string[]> {
  if (req.permissoes) return req.permissoes;
  if (req.userId === undefined || req.workspaceId === undefined) {
    // Rota protegida registrada antes de requireAuth/resolverWorkspace: erro de programacao.
    throw new Error("permissao verificada antes de autenticar e resolver o workspace");
  }
  req.permissoes = await storage.getPermissoesNoWorkspace(req.userId, req.workspaceId);
  return req.permissoes;
}

export type MiddlewareDePermissao = ((req: Request, res: Response, next: NextFunction) => void) & {
  // Lido pelo teste que confere que toda rota protegida declara a permissao.
  permissoesExigidas: readonly string[];
};

// Exige todas as permissoes informadas. Sem alguma delas: 403.
export function requirePermission(...exigidas: string[]): MiddlewareDePermissao {
  const middleware = (req: Request, res: Response, next: NextFunction) => {
    permissoesDaRequisicao(req)
      .then((permissoes) => {
        if (exigidas.every((p) => permissoes.includes(p))) return next();
        res.status(403).json(ERRO_SEM_PERMISSAO);
      })
      .catch(next);
  };
  return Object.assign(middleware, { permissoesExigidas: exigidas });
}
