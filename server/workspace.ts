import type { Request, Response, NextFunction } from "express";
import { storage } from "./storage";

// Escopo por workspace (DEV-437, v2.0.0). Ponto unico onde a requisicao ganha o
// workspace do usuario autenticado. Rotas financeiras leem so `workspaceDaRequisicao(req)`
// e nunca `req.session.userId` nem `workspaceId` vindo do corpo ou da query.

declare global {
  namespace Express {
    interface Request {
      // Usuario autenticado (sessao ou Bearer). requireAuth da DEV-436 preenche; enquanto
      // ela nao entra, cai no cookie de sessao.
      userId?: number;
      // Workspace do usuario autenticado, resolvido uma vez por requisicao.
      workspaceId?: number;
    }
  }
}

function usuarioDaRequisicao(req: Request): number | undefined {
  return req.userId ?? req.session?.userId;
}

// Middleware: roda depois de requireAuth. Usuario sem vinculo recebe 403 (na duvida,
// negar acesso; docs/canonicos/CONTEXT.md).
export async function resolverWorkspace(req: Request, res: Response, next: NextFunction) {
  try {
    const userId = usuarioDaRequisicao(req);
    if (!userId) {
      return res.status(401).json({ error: "Não autenticado" });
    }
    if (req.workspaceId === undefined) {
      const workspaceId = await storage.getWorkspaceIdDoUsuario(userId);
      if (workspaceId === undefined) {
        return res.status(403).json({ error: "Usuário sem workspace." });
      }
      req.workspaceId = workspaceId;
    }
    next();
  } catch (err) {
    next(err);
  }
}

export function workspaceDaRequisicao(req: Request): number {
  if (req.workspaceId === undefined) {
    // Rota financeira registrada antes de resolverWorkspace: erro de programacao.
    throw new Error("workspace nao resolvido para a requisicao");
  }
  return req.workspaceId;
}

// Entidades financeiras nao expoem `workspaceId` nas respostas (API_CONTRACT,
// "Autenticacao, escopo e permissoes"). Aceita um registro ou uma lista.
type SemWorkspaceId<T> = T extends Array<infer U> ? Array<Omit<U, "workspaceId">> : Omit<T, "workspaceId">;

function tirarWorkspaceId<T extends object>(registro: T): Omit<T, "workspaceId"> {
  const { workspaceId: _interno, ...publico } = registro as T & { workspaceId?: unknown };
  return publico;
}

export function paraResposta<T extends object>(valor: T): SemWorkspaceId<T> {
  if (Array.isArray(valor)) {
    return valor.map((item) => tirarWorkspaceId(item)) as SemWorkspaceId<T>;
  }
  return tirarWorkspaceId(valor) as SemWorkspaceId<T>;
}
