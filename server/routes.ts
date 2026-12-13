import { Router, Request, Response, NextFunction } from "express";
import { storage } from "./storage";
import type { ParsedQs } from "qs";
import rateLimit from "express-rate-limit";
import { requireAuth, requirePermission, ERRO_BLOQUEADO, estaBloqueado } from "./auth";
import { resolverWorkspace, workspaceDaRequisicao, paraResposta } from "./workspace";
import { hashPassword, verifyPassword } from "./passwords";
import { generateToken, hashToken, isExpired, expiryFromNow } from "./tokens";
import { sendInviteEmail, sendResetPasswordEmail } from "./email";
import { createAccessToken } from "./accessTokens";
import {
  issueRefreshToken,
  rotateRefreshToken,
  revokeRefreshToken,
  revokeAllRefreshTokensForUser,
  normalizeDeviceName,
} from "./refreshTokens";
import type { Token, User } from "@shared/schema";
import type { GrupoDeAcesso, MembroDoWorkspace } from "./storage";
import {
  CATALOGO_PERMISSOES,
  GRUPO_ADMINISTRADOR,
  GRUPO_MEMBRO,
  PERMISSAO_GERIR_ACESSOS,
  normalizarPermissoes,
  permissaoValida,
} from "@shared/permissoes";

const router = Router();

function getQueryString(value: unknown): string | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value === "string") return value;
  if (Array.isArray(value) && value.length > 0 && typeof value[0] === "string") {
    return value[0];
  }
  return undefined;
}

function getParamString(value: string | string[]): string {
  if (Array.isArray(value)) {
    return value[0] || "";
  }
  return value;
}

const asyncHandler = (fn: (req: Request, res: Response, next: NextFunction) => Promise<any>) =>
  (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };

const loginRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  // Conta so tentativas falhas: logins validos nao devem bloquear quem compartilha o IP.
  skipSuccessfulRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Muitas tentativas. Tente novamente em alguns minutos." },
});

router.post("/auth/login", loginRateLimit, asyncHandler(async (req, res) => {
  const { email, senha } = req.body ?? {};
  if (typeof email !== "string" || typeof senha !== "string") {
    return res.status(400).json({ error: "email e senha são obrigatórios" });
  }

  const user = await storage.getUserByEmail(email.trim().toLowerCase());
  const senhaValida = user ? await verifyPassword(senha, user.passwordHash) : false;
  if (!user || !senhaValida) {
    return res.status(401).json({ error: "email ou senha inválidos" });
  }
  // So depois da senha certa, para nao revelar quem esta bloqueado.
  if (estaBloqueado(user)) {
    return res.status(403).json(ERRO_BLOQUEADO);
  }

  await storage.registrarLogin(user.id);
  req.session.regenerate((err) => {
    if (err) return res.status(500).json({ error: "Erro ao iniciar sessao" });
    req.session.userId = user.id;
    montarAuthUser(user).then((authUser) => res.json(authUser), (erro) => res.status(500).json({ error: String(erro?.message ?? erro) }));
  });
}));

router.post("/auth/logout", asyncHandler(async (req, res) => {
  req.session.destroy((err) => {
    if (err) return res.status(500).json({ error: "Erro ao encerrar sessao" });
    res.clearCookie("connect.sid");
    res.json({ success: true });
  });
}));

router.get("/auth/me", requireAuth, asyncHandler(async (req, res) => {
  res.json(await montarAuthUser(req.authUser!));
}));

// AuthUser do contrato (API_CONTRACT, "Entidades de acesso"): `workspace` e `permissions`
// (DEV-443) vem do vinculo e dos grupos do usuario. Sem vinculo: workspace nulo e nenhuma
// permissao.
async function montarAuthUser(user: User) {
  const base = { id: user.id, email: user.email, name: user.name, isAdmin: user.isAdmin, status: user.status };
  const workspaceId = await storage.getWorkspaceIdDoUsuario(user.id);
  const workspace = workspaceId === undefined ? undefined : await storage.getWorkspace(workspaceId);
  if (!workspace) return { ...base, workspace: null, permissions: [] as string[] };
  return {
    ...base,
    workspace: { id: workspace.id, name: workspace.name },
    permissions: await storage.getPermissoesNoWorkspace(user.id, workspace.id),
  };
}

// Login por token (PWA e app), DEV-436. Contrato em docs/canonicos/API_CONTRACT.md.
async function sendTokenPair(res: Response, user: User, refresh: { refreshToken: string; expiresAt: Date }) {
  const access = createAccessToken(user.id);
  const authUser = await montarAuthUser(user);
  res.setHeader("Cache-Control", "no-store");
  res.json({
    accessToken: access.token,
    accessTokenExpiresAt: access.expiresAt.toISOString(),
    refreshToken: refresh.refreshToken,
    refreshTokenExpiresAt: refresh.expiresAt.toISOString(),
    user: authUser,
  });
}

const REFRESH_INVALIDO = { error: "Sessão expirada. Entre novamente." };

router.post("/auth/mobile/login", loginRateLimit, asyncHandler(async (req, res) => {
  const { email, senha, deviceName } = req.body ?? {};
  if (typeof email !== "string" || typeof senha !== "string") {
    return res.status(400).json({ error: "email e senha são obrigatórios" });
  }

  const user = await storage.getUserByEmail(email.trim().toLowerCase());
  const senhaValida = user ? await verifyPassword(senha, user.passwordHash) : false;
  if (!user || !senhaValida) {
    return res.status(401).json({ error: "email ou senha inválidos" });
  }
  if (estaBloqueado(user)) {
    return res.status(403).json(ERRO_BLOQUEADO);
  }

  await storage.registrarLogin(user.id);
  const refresh = await issueRefreshToken(user.id, normalizeDeviceName(deviceName));
  await sendTokenPair(res, user, refresh);
}));

router.post("/auth/mobile/refresh", asyncHandler(async (req, res) => {
  const { refreshToken } = req.body ?? {};
  if (typeof refreshToken !== "string" || !refreshToken) {
    return res.status(400).json({ error: "refreshToken é obrigatório" });
  }

  const rotacao = await rotateRefreshToken(refreshToken);
  if (!rotacao.ok) return res.status(401).json(REFRESH_INVALIDO);

  const user = await storage.getUserById(rotacao.userId);
  if (!user) return res.status(401).json(REFRESH_INVALIDO);
  if (estaBloqueado(user)) {
    // O bloqueio ja revoga os refresh tokens; isto cobre um token emitido na corrida.
    await revokeAllRefreshTokensForUser(user.id);
    return res.status(403).json(ERRO_BLOQUEADO);
  }
  await sendTokenPair(res, user, rotacao);
}));

router.post("/auth/mobile/logout", asyncHandler(async (req, res) => {
  const { refreshToken } = req.body ?? {};
  if (typeof refreshToken !== "string" || !refreshToken) {
    return res.status(400).json({ error: "refreshToken é obrigatório" });
  }
  await revokeRefreshToken(refreshToken);
  res.json({ success: true });
}));

const forgotPasswordRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Muitas tentativas. Tente novamente em alguns minutos." },
});

const CONVITE_INVALIDO = { error: "Convite inválido ou expirado" };

type DestinoDoConvite =
  | { tipo: "existente"; workspaceId: number; workspaceName: string; groupId: number | undefined }
  | { tipo: "novo"; workspaceName: string };

// Para onde o convite leva (DEV-443). Convite antigo, sem workspace gravado, vai para o
// workspace de quem convidou (a migracao 0004 ja preenche os pendentes). Grupo excluido
// depois do convite cai no grupo Membro.
async function destinoDoConvite(convite: Token): Promise<DestinoDoConvite | undefined> {
  let workspaceId = convite.workspaceId ?? undefined;
  if (workspaceId === undefined && convite.workspaceName) {
    return { tipo: "novo", workspaceName: convite.workspaceName };
  }
  if (workspaceId === undefined && convite.createdByUserId) {
    workspaceId = await storage.getWorkspaceIdDoUsuario(convite.createdByUserId);
  }
  if (workspaceId === undefined) return undefined;
  const workspace = await storage.getWorkspace(workspaceId);
  if (!workspace) return undefined;
  const grupos = await storage.getGrupos(workspaceId);
  const grupo = grupos.find((g) => g.id === convite.groupId) ?? grupos.find((g) => g.name === GRUPO_MEMBRO);
  return { tipo: "existente", workspaceId, workspaceName: workspace.name, groupId: grupo?.id };
}

router.get("/auth/invites/:token", asyncHandler(async (req, res) => {
  const rawToken = getParamString(req.params.token);
  const found = await storage.getTokenByHash(hashToken(rawToken), "invite");
  if (!found || found.usedAt || isExpired(found.expiresAt)) {
    return res.status(400).json(CONVITE_INVALIDO);
  }
  const destino = await destinoDoConvite(found);
  if (!destino) return res.status(400).json(CONVITE_INVALIDO);
  res.json({ email: found.email, workspaceName: destino.workspaceName });
}));

router.post("/auth/invites/:token/redeem", asyncHandler(async (req, res) => {
  const rawToken = getParamString(req.params.token);
  const { name, senha } = req.body ?? {};
  if (typeof name !== "string" || !name.trim() || typeof senha !== "string" || !senha) {
    return res.status(400).json({ error: "nome e senha são obrigatórios" });
  }

  const found = await storage.getTokenByHash(hashToken(rawToken), "invite");
  if (!found || found.usedAt || isExpired(found.expiresAt)) {
    return res.status(400).json(CONVITE_INVALIDO);
  }

  const existente = await storage.getUserByEmail(found.email);
  if (existente) {
    return res.status(400).json({ error: "Já existe conta com esse email" });
  }

  const destino = await destinoDoConvite(found);
  if (!destino) return res.status(400).json(CONVITE_INVALIDO);

  const passwordHash = await hashPassword(senha);
  const dados = { email: found.email, passwordHash, name: name.trim() };
  let user: User;
  if (destino.tipo === "novo") {
    const criado = await storage.criarUsuarioComWorkspaceNovo(dados, destino.workspaceName);
    user = criado.user;
    await storage.registrarAuditoria({
      workspaceId: criado.workspace.id,
      actorUserId: user.id,
      action: "workspace.created",
      targetType: "workspace",
      targetId: String(criado.workspace.id),
      metadata: { name: criado.workspace.name, conviteDe: found.createdByUserId },
    });
  } else {
    const grupos = destino.groupId === undefined ? [] : [destino.groupId];
    user = await storage.criarUsuarioNoWorkspace(dados, destino.workspaceId, "member", grupos);
  }
  await storage.markTokenUsed(found.id);
  await storage.markInviteTokensUsedForEmail(found.email);
  await storage.registrarLogin(user.id);
  const authUser = await montarAuthUser(user);

  req.session.regenerate((err) => {
    if (err) return res.status(500).json({ error: "Erro ao iniciar sessao" });
    req.session.userId = user.id;
    res.json(authUser);
  });
}));

router.post("/auth/forgot-password", forgotPasswordRateLimit, asyncHandler(async (req, res) => {
  const { email } = req.body ?? {};
  if (typeof email !== "string") {
    return res.status(400).json({ error: "email é obrigatório" });
  }

  const emailNormalizado = email.trim().toLowerCase();

  (async () => {
    try {
      const user = await storage.getUserByEmail(emailNormalizado);
      if (user) {
        const rawToken = generateToken();
        await storage.createToken({
          email: user.email,
          tokenHash: hashToken(rawToken),
          type: "reset",
          userId: user.id,
          expiresAt: expiryFromNow(1),
        });
        await sendResetPasswordEmail(user.email, rawToken);
      }
    } catch (err) {
      console.error("Erro ao enviar email de recuperacao:", err);
    }
  })();

  res.json({ message: "Se esse email tiver uma conta, enviamos um link de redefinição." });
}));

router.get("/auth/reset-password/:token", asyncHandler(async (req, res) => {
  const rawToken = getParamString(req.params.token);
  const found = await storage.getTokenByHash(hashToken(rawToken), "reset");
  if (!found || found.usedAt || isExpired(found.expiresAt)) {
    return res.status(400).json({ error: "Link inválido ou expirado" });
  }
  res.json({ valid: true });
}));

router.post("/auth/reset-password/:token", asyncHandler(async (req, res) => {
  const rawToken = getParamString(req.params.token);
  const { senha } = req.body ?? {};
  if (typeof senha !== "string" || !senha) {
    return res.status(400).json({ error: "senha é obrigatória" });
  }

  const found = await storage.getTokenByHash(hashToken(rawToken), "reset");
  if (!found || found.usedAt || isExpired(found.expiresAt) || !found.userId) {
    return res.status(400).json({ error: "Link inválido ou expirado" });
  }

  const passwordHash = await hashPassword(senha);
  await storage.updateUserPassword(found.userId, passwordHash);
  await storage.markTokenUsed(found.id);
  await storage.markResetTokensUsedForUser(found.userId);
  await storage.deleteSessionsForUser(found.userId);
  await revokeAllRefreshTokensForUser(found.userId);

  res.json({ success: true });
}));

router.use(requireAuth);

// ---- Acessos (DEV-445 e DEV-443). Contrato em docs/canonicos/API_CONTRACT.md, secao "Acessos". ----
// Toda rota exige a permissao `access.manage` (vem dos grupos de acesso) e atua so no
// workspace de quem chama: usuario ou grupo de outro workspace responde 404.
router.use("/admin", resolverWorkspace, requirePermission(PERMISSAO_GERIR_ACESSOS));

const USUARIO_NAO_ENCONTRADO = { error: "Usuário não encontrado" };
const EMAIL_VALIDO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function toAdminUser(m: MembroDoWorkspace, groupIds: number[]) {
  return {
    id: m.id,
    email: m.email,
    name: m.name,
    isAdmin: m.isAdmin,
    status: m.status,
    lastLoginAt: m.lastLoginAt,
    role: m.role,
    createdAt: m.createdAt,
    groupIds,
  };
}

async function adminUserDoMembro(req: Request, m: MembroDoWorkspace) {
  const grupos = await storage.getGruposDosMembros(workspaceDaRequisicao(req));
  return toAdminUser(m, grupos.get(m.id) ?? []);
}

const GRUPO_NAO_ENCONTRADO = { error: "Grupo não encontrado" };
const ERRO_SO_ADMIN_DA_PLATAFORMA = { error: "Só o admin da plataforma pode fazer isso." };
const ERRO_CONTA_DE_ADMIN_DA_PLATAFORMA = {
  error: "Só o admin da plataforma pode mudar o email, bloquear ou excluir a conta de outro admin da plataforma.",
};

// A conta de um admin da plataforma vale fora deste workspace. Quem so gerencia acessos
// no workspace nao pode trocar o email (o reset de senha iria para o novo endereco),
// bloquear nem excluir essa conta.
function protegeContaDeAdminDaPlataforma(req: Request, alvo: { isAdmin: boolean }): boolean {
  return alvo.isAdmin && !req.authUser!.isAdmin;
}

// Quantos membros do workspace ficam no grupo Administrador se `semUsuario` sair dele.
async function membrosAdministradoresRestantes(workspaceId: number, semUsuario: number): Promise<number> {
  const administrador = await storage.getGrupoPorNome(workspaceId, GRUPO_ADMINISTRADOR);
  if (!administrador) return 0;
  const grupos = await storage.getGruposDosMembros(workspaceId);
  let total = 0;
  for (const [userId, ids] of grupos) {
    if (userId !== semUsuario && ids.includes(administrador.id)) total += 1;
  }
  return total;
}

// Lista de permissoes vinda do corpo: array de strings do catalogo. Devolve a lista
// normalizada (editar inclui ler) ou undefined se invalida.
function lerPermissoes(valor: unknown): string[] | undefined {
  if (!Array.isArray(valor)) return undefined;
  if (!valor.every((p) => permissaoValida(p))) return undefined;
  return normalizarPermissoes(valor as string[]);
}

function lerNomeDeGrupo(valor: unknown): string | undefined {
  if (typeof valor !== "string") return undefined;
  const nome = valor.trim();
  if (!nome || nome.length > 100) return undefined;
  return nome;
}

async function grupoAlvo(req: Request): Promise<GrupoDeAcesso | undefined> {
  const id = Number(getParamString(req.params.id));
  if (!Number.isInteger(id) || id <= 0) return undefined;
  return storage.getGrupo(workspaceDaRequisicao(req), id);
}

// Linha na trilha de auditoria. `metadata` nunca leva senha, token ou hash (RULES.md).
async function auditar(
  req: Request,
  action: string,
  targetType: "user" | "group" | "invite" | "workspace",
  targetId: number | string | null,
  metadata?: Record<string, unknown>,
) {
  await storage.registrarAuditoria({
    workspaceId: workspaceDaRequisicao(req),
    actorUserId: req.userId!,
    action,
    targetType,
    targetId: targetId === null ? null : String(targetId),
    metadata: metadata ?? null,
  });
}

// Usuario alvo, so se for do workspace de quem chama.
async function membroAlvo(req: Request): Promise<MembroDoWorkspace | undefined> {
  const id = Number(getParamString(req.params.id));
  if (!Number.isInteger(id) || id <= 0) return undefined;
  return storage.getMembroDoWorkspace(workspaceDaRequisicao(req), id);
}

router.get("/admin/users", asyncHandler(async (req, res) => {
  const workspaceId = workspaceDaRequisicao(req);
  const membros = await storage.getMembrosDoWorkspace(workspaceId);
  const grupos = await storage.getGruposDosMembros(workspaceId);
  res.json(membros.map((m) => toAdminUser(m, grupos.get(m.id) ?? [])));
}));

// Convites pendentes do workspace. Convite para workspace novo nao aparece aqui (e do
// workspace que ainda vai nascer).
router.get("/admin/invites", asyncHandler(async (req, res) => {
  const convites = await storage.getConvitesPendentes(workspaceDaRequisicao(req));
  res.json(
    convites.map((c) => ({ email: c.email, groupId: c.groupId ?? null, expiresAt: c.expiresAt, createdAt: c.createdAt })),
  );
}));

router.post("/admin/users/invite", asyncHandler(async (req, res) => {
  const { email, groupId, newWorkspaceName } = req.body ?? {};
  if (typeof email !== "string" || !email.trim()) {
    return res.status(400).json({ error: "email é obrigatório" });
  }
  const workspaceId = workspaceDaRequisicao(req);

  // Destino: workspace novo (so admin da plataforma) ou o workspace de quem convida, no
  // grupo `groupId` (sem `groupId`, grupo Membro).
  let nomeWorkspaceNovo: string | undefined;
  let grupoDoConvite: number | undefined;
  if (newWorkspaceName !== undefined) {
    if (!req.authUser!.isAdmin) return res.status(403).json(ERRO_SO_ADMIN_DA_PLATAFORMA);
    if (typeof newWorkspaceName !== "string" || !newWorkspaceName.trim() || newWorkspaceName.trim().length > 255) {
      return res.status(400).json({ error: "Nome do workspace novo inválido" });
    }
    nomeWorkspaceNovo = newWorkspaceName.trim();
  } else if (groupId === undefined || groupId === null) {
    grupoDoConvite = (await storage.getGrupoPorNome(workspaceId, GRUPO_MEMBRO))?.id;
  } else {
    const grupo = Number.isInteger(groupId) ? await storage.getGrupo(workspaceId, groupId) : undefined;
    if (!grupo) return res.status(400).json({ error: "Grupo inválido" });
    grupoDoConvite = grupo.id;
  }

  const emailNormalizado = email.trim().toLowerCase();
  if (!EMAIL_VALIDO.test(emailNormalizado)) {
    return res.status(400).json({ error: "email inválido" });
  }
  const existente = await storage.getUserByEmail(emailNormalizado);
  if (existente) {
    return res.status(400).json({ error: "Já existe conta com esse email" });
  }

  const rawToken = generateToken();
  await storage.createToken({
    email: emailNormalizado,
    tokenHash: hashToken(rawToken),
    type: "invite",
    createdByUserId: req.userId!,
    expiresAt: expiryFromNow(24 * 7),
    workspaceId: nomeWorkspaceNovo === undefined ? workspaceId : null,
    groupId: nomeWorkspaceNovo === undefined ? grupoDoConvite ?? null : null,
    workspaceName: nomeWorkspaceNovo ?? null,
  });

  try {
    await sendInviteEmail(emailNormalizado, rawToken);
  } catch (err) {
    console.error("Erro ao enviar email de convite:", err);
    return res.status(502).json({ error: "Convite criado mas falhou ao enviar o email. Tente convidar de novo." });
  }
  await auditar(
    req,
    "user.invited",
    "invite",
    null,
    nomeWorkspaceNovo === undefined
      ? { email: emailNormalizado, groupId: grupoDoConvite ?? null }
      : { email: emailNormalizado, newWorkspaceName: nomeWorkspaceNovo },
  );
  res.json({ success: true });
}));

router.patch("/admin/users/:id", asyncHandler(async (req, res) => {
  const alvo = await membroAlvo(req);
  if (!alvo) return res.status(404).json(USUARIO_NAO_ENCONTRADO);

  const workspaceId = workspaceDaRequisicao(req);
  const { name, email, isAdmin, role, groupIds } = req.body ?? {};
  if (
    groupIds !== undefined &&
    (!Array.isArray(groupIds) || groupIds.length === 0 || !groupIds.every((g) => Number.isInteger(g) && g > 0))
  ) {
    return res.status(400).json({ error: "groupIds deve ser uma lista com ao menos um grupo" });
  }
  if (name !== undefined && (typeof name !== "string" || !name.trim())) {
    return res.status(400).json({ error: "nome inválido" });
  }
  if (email !== undefined && (typeof email !== "string" || !EMAIL_VALIDO.test(email.trim().toLowerCase()))) {
    return res.status(400).json({ error: "email inválido" });
  }
  if (isAdmin !== undefined && typeof isAdmin !== "boolean") {
    return res.status(400).json({ error: "isAdmin inválido" });
  }
  if (role !== undefined && role !== "owner" && role !== "member") {
    return res.status(400).json({ error: "role deve ser owner ou member" });
  }

  const mudancas: Record<string, { de: unknown; para: unknown }> = {};
  const patch: { name?: string; email?: string; isAdmin?: boolean } = {};
  if (typeof name === "string" && name.trim() !== alvo.name) {
    patch.name = name.trim();
    mudancas.name = { de: alvo.name, para: patch.name };
  }
  if (typeof email === "string" && email.trim().toLowerCase() !== alvo.email) {
    if (protegeContaDeAdminDaPlataforma(req, alvo)) return res.status(403).json(ERRO_CONTA_DE_ADMIN_DA_PLATAFORMA);
    const novoEmail = email.trim().toLowerCase();
    if (await storage.emailEmUsoPorOutro(novoEmail, alvo.id)) {
      return res.status(400).json({ error: "Já existe conta com esse email" });
    }
    patch.email = novoEmail;
    mudancas.email = { de: alvo.email, para: novoEmail };
  }
  if (typeof isAdmin === "boolean" && isAdmin !== alvo.isAdmin) {
    // Admin da plataforma so e dado ou tirado por outro admin da plataforma.
    if (!req.authUser!.isAdmin) return res.status(403).json(ERRO_SO_ADMIN_DA_PLATAFORMA);
    if (alvo.id === req.userId && isAdmin === false) {
      return res.status(400).json({ error: "Você não pode remover seu próprio acesso de admin" });
    }
    patch.isAdmin = isAdmin;
    mudancas.isAdmin = { de: alvo.isAdmin, para: isAdmin };
  }
  const gruposAtuais = (await storage.getGruposDosMembros(workspaceId)).get(alvo.id) ?? [];
  let novosGrupos: number[] | undefined;
  if (Array.isArray(groupIds)) {
    const ids = [...new Set(groupIds as number[])].sort((a, b) => a - b);
    const doWorkspace = new Set((await storage.getGrupos(workspaceId)).map((g) => g.id));
    if (!ids.every((id) => doWorkspace.has(id))) {
      return res.status(400).json({ error: "Grupo inválido" });
    }
    const atuaisOrdenados = [...gruposAtuais].sort((a, b) => a - b);
    if (ids.join(",") !== atuaisOrdenados.join(",")) {
      const administrador = await storage.getGrupoPorNome(workspaceId, GRUPO_ADMINISTRADOR);
      const saiDoAdministrador =
        administrador !== undefined && gruposAtuais.includes(administrador.id) && !ids.includes(administrador.id);
      if (saiDoAdministrador && alvo.id === req.userId) {
        return res.status(400).json({ error: "Você não pode tirar a si mesmo do grupo Administrador" });
      }
      if (saiDoAdministrador && (await membrosAdministradoresRestantes(workspaceId, alvo.id)) === 0) {
        return res.status(400).json({ error: "O workspace precisa de ao menos um membro no grupo Administrador." });
      }
      novosGrupos = ids;
      mudancas.groupIds = { de: atuaisOrdenados, para: ids };
    }
  }
  if (role !== undefined && role !== alvo.role) {
    if (alvo.role === "owner") {
      const membros = await storage.getMembrosDoWorkspace(workspaceId);
      if (membros.filter((m) => m.role === "owner").length <= 1) {
        return res.status(400).json({ error: "O workspace precisa de ao menos um dono. Passe a posse para outra pessoa antes." });
      }
    }
    mudancas.role = { de: alvo.role, para: role };
  }

  if (Object.keys(mudancas).length === 0) {
    return res.json(toAdminUser(alvo, gruposAtuais));
  }
  if (Object.keys(patch).length > 0) await storage.updateUser(alvo.id, patch);
  if (mudancas.role) await storage.setRoleNoWorkspace(workspaceId, alvo.id, role);
  if (novosGrupos) await storage.setGruposDoUsuario(workspaceId, alvo.id, novosGrupos);

  await auditar(req, "user.updated", "user", alvo.id, { mudancas });
  const atualizado = await storage.getMembroDoWorkspace(workspaceId, alvo.id);
  res.json(await adminUserDoMembro(req, atualizado!));
}));

// Bloquear: status blocked, derruba as sessoes web e revoga os refresh tokens. O access
// token que ainda nao expirou para de valer porque requireAuth confere o status.
router.post("/admin/users/:id/block", asyncHandler(async (req, res) => {
  const alvo = await membroAlvo(req);
  if (!alvo) return res.status(404).json(USUARIO_NAO_ENCONTRADO);
  if (alvo.id === req.userId) {
    return res.status(400).json({ error: "Você não pode bloquear a si mesmo" });
  }
  if (protegeContaDeAdminDaPlataforma(req, alvo)) return res.status(403).json(ERRO_CONTA_DE_ADMIN_DA_PLATAFORMA);

  if (alvo.status !== "blocked") {
    await storage.setUserStatus(alvo.id, "blocked");
    await auditar(req, "user.blocked", "user", alvo.id, { email: alvo.email });
  }
  await storage.deleteSessionsForUser(alvo.id);
  await revokeAllRefreshTokensForUser(alvo.id);

  res.json(await adminUserDoMembro(req, { ...alvo, status: "blocked" }));
}));

router.post("/admin/users/:id/unblock", asyncHandler(async (req, res) => {
  const alvo = await membroAlvo(req);
  if (!alvo) return res.status(404).json(USUARIO_NAO_ENCONTRADO);

  if (alvo.status !== "active") {
    await storage.setUserStatus(alvo.id, "active");
    await auditar(req, "user.unblocked", "user", alvo.id, { email: alvo.email });
  }
  res.json(await adminUserDoMembro(req, { ...alvo, status: "active" }));
}));

// Reset de senha pelo admin: so envia o e-mail de redefinicao (o admin nunca define nem
// ve senha). O link e o mesmo do "Esqueci a senha" e expira em 1 hora.
router.post("/admin/users/:id/reset-password", asyncHandler(async (req, res) => {
  const alvo = await membroAlvo(req);
  if (!alvo) return res.status(404).json(USUARIO_NAO_ENCONTRADO);

  const rawToken = generateToken();
  await storage.createToken({
    email: alvo.email,
    tokenHash: hashToken(rawToken),
    type: "reset",
    userId: alvo.id,
    createdByUserId: req.userId!,
    expiresAt: expiryFromNow(1),
  });

  try {
    await sendResetPasswordEmail(alvo.email, rawToken);
  } catch (err) {
    console.error("Erro ao enviar email de redefinicao:", err);
    return res.status(502).json({ error: "Falhou ao enviar o email de redefinição. Tente de novo." });
  }
  await auditar(req, "user.password_reset_sent", "user", alvo.id, { email: alvo.email });
  res.json({ success: true });
}));

router.delete("/admin/users/:id", asyncHandler(async (req, res) => {
  const alvo = await membroAlvo(req);
  if (!alvo) return res.status(404).json(USUARIO_NAO_ENCONTRADO);
  if (alvo.id === req.userId) {
    return res.status(400).json({ error: "Você não pode deletar a própria conta" });
  }
  if (protegeContaDeAdminDaPlataforma(req, alvo)) return res.status(403).json(ERRO_CONTA_DE_ADMIN_DA_PLATAFORMA);
  if (alvo.role === "owner") {
    const membros = await storage.getMembrosDoWorkspace(workspaceDaRequisicao(req));
    if (membros.filter((m) => m.role === "owner").length <= 1) {
      return res.status(400).json({ error: "O workspace precisa de ao menos um dono. Passe a posse para outra pessoa antes." });
    }
  }
  const administrador = await storage.getGrupoPorNome(workspaceDaRequisicao(req), GRUPO_ADMINISTRADOR);
  const gruposDoAlvo = (await storage.getGruposDosMembros(workspaceDaRequisicao(req))).get(alvo.id) ?? [];
  if (
    administrador &&
    gruposDoAlvo.includes(administrador.id) &&
    (await membrosAdministradoresRestantes(workspaceDaRequisicao(req), alvo.id)) === 0
  ) {
    return res.status(400).json({ error: "O workspace precisa de ao menos um membro no grupo Administrador." });
  }

  await storage.deleteSessionsForUser(alvo.id);
  await revokeAllRefreshTokensForUser(alvo.id);
  const deleted = await storage.deleteUser(alvo.id);
  if (!deleted) return res.status(404).json(USUARIO_NAO_ENCONTRADO);
  await storage.markInviteTokensUsedForEmail(alvo.email);
  await auditar(req, "user.deleted", "user", alvo.id, { email: alvo.email, name: alvo.name });
  res.json({ success: true });
}));

// ---- Grupos e permissoes (DEV-443) ----

router.get("/admin/permissions", (_req, res) => {
  res.json(CATALOGO_PERMISSOES);
});

router.get("/admin/groups", asyncHandler(async (req, res) => {
  res.json(await storage.getGrupos(workspaceDaRequisicao(req)));
}));

router.post("/admin/groups", asyncHandler(async (req, res) => {
  const workspaceId = workspaceDaRequisicao(req);
  const nome = lerNomeDeGrupo(req.body?.name);
  if (!nome) return res.status(400).json({ error: "nome inválido" });
  const permissoes = lerPermissoes(req.body?.permissions);
  if (!permissoes) return res.status(400).json({ error: "Permissão fora do catálogo" });
  if (await storage.nomeDeGrupoEmUso(workspaceId, nome)) {
    return res.status(400).json({ error: "Já existe um grupo com esse nome" });
  }

  const id = await storage.createGrupo(workspaceId, nome, permissoes);
  await auditar(req, "group.created", "group", id, { name: nome, permissions: permissoes });
  res.json(await storage.getGrupo(workspaceId, id));
}));

router.patch("/admin/groups/:id", asyncHandler(async (req, res) => {
  const workspaceId = workspaceDaRequisicao(req);
  const grupo = await grupoAlvo(req);
  if (!grupo) return res.status(404).json(GRUPO_NAO_ENCONTRADO);

  const { name, permissions } = req.body ?? {};
  const mudancas: Record<string, { de: unknown; para: unknown }> = {};
  const patch: { name?: string; permissions?: string[] } = {};

  if (name !== undefined) {
    const nome = lerNomeDeGrupo(name);
    if (!nome) return res.status(400).json({ error: "nome inválido" });
    if (nome !== grupo.name) {
      if (grupo.isSystem) return res.status(400).json({ error: "Grupo padrão não pode ser renomeado" });
      if (await storage.nomeDeGrupoEmUso(workspaceId, nome, grupo.id)) {
        return res.status(400).json({ error: "Já existe um grupo com esse nome" });
      }
      patch.name = nome;
      mudancas.name = { de: grupo.name, para: nome };
    }
  }
  if (permissions !== undefined) {
    const permissoes = lerPermissoes(permissions);
    if (!permissoes) return res.status(400).json({ error: "Permissão fora do catálogo" });
    if (permissoes.join(",") !== grupo.permissions.join(",")) {
      // O Administrador tem sempre o catalogo inteiro.
      if (grupo.isSystem && grupo.name === GRUPO_ADMINISTRADOR) {
        return res.status(400).json({ error: "As permissões do grupo Administrador não podem ser reduzidas" });
      }
      patch.permissions = permissoes;
      mudancas.permissions = { de: grupo.permissions, para: permissoes };
    }
  }

  if (Object.keys(mudancas).length === 0) return res.json(grupo);
  await storage.updateGrupo(workspaceId, grupo.id, patch);
  await auditar(req, "group.updated", "group", grupo.id, { name: patch.name ?? grupo.name, mudancas });
  res.json(await storage.getGrupo(workspaceId, grupo.id));
}));

router.delete("/admin/groups/:id", asyncHandler(async (req, res) => {
  const workspaceId = workspaceDaRequisicao(req);
  const grupo = await grupoAlvo(req);
  if (!grupo) return res.status(404).json(GRUPO_NAO_ENCONTRADO);
  if (grupo.isSystem) return res.status(409).json({ error: "Grupo padrão não pode ser excluído" });
  if (grupo.memberCount > 0) {
    return res.status(409).json({ error: "Grupo com membros não pode ser excluído. Tire os membros antes." });
  }

  await storage.deleteGrupo(workspaceId, grupo.id);
  await auditar(req, "group.deleted", "group", grupo.id, { name: grupo.name, permissions: grupo.permissions });
  res.json({ success: true });
}));

// Trilha de auditoria do workspace, mais recentes primeiro.
router.get("/admin/audit", asyncHandler(async (req, res) => {
  const limitTexto = getQueryString(req.query.limit);
  const beforeTexto = getQueryString(req.query.before);
  const limit = limitTexto === undefined ? 50 : Number(limitTexto);
  const before = beforeTexto === undefined ? undefined : Number(beforeTexto);
  if (!Number.isInteger(limit) || limit < 1 || limit > 200) {
    return res.status(400).json({ error: "limit deve ser um inteiro de 1 a 200" });
  }
  if (before !== undefined && (!Number.isInteger(before) || before < 1)) {
    return res.status(400).json({ error: "before inválido" });
  }

  const linhas = await storage.getAuditoria(workspaceDaRequisicao(req), limit, before);
  res.json(
    linhas.map(({ entrada, actorName }) => ({
      id: entrada.id,
      createdAt: entrada.createdAt,
      actor: entrada.actorUserId === null ? null : { id: entrada.actorUserId, name: actorName },
      action: entrada.action,
      targetType: entrada.targetType,
      targetId: entrada.targetId,
      metadata: entrada.metadata,
    })),
  );
}));

// Daqui para baixo, rotas financeiras: o workspace do usuario e resolvido uma vez por
// requisicao (server/workspace.ts) e toda chamada a storage leva esse workspaceId (DEV-437).
router.use(resolverWorkspace);

router.get("/categories", requirePermission("categories.read"), asyncHandler(async (req, res) => {
  const categories = await storage.getCategories(workspaceDaRequisicao(req));
  res.json(paraResposta(categories));
}));

router.post("/categories", requirePermission("categories.write"), asyncHandler(async (req, res) => {
  const category = await storage.createCategory(workspaceDaRequisicao(req), req.body);
  res.json(paraResposta(category));
}));

router.patch("/categories/:id", requirePermission("categories.write"), asyncHandler(async (req, res) => {
  const id = getParamString(req.params.id);
  const category = await storage.updateCategory(workspaceDaRequisicao(req), parseInt(id), req.body);
  if (!category) return res.status(404).json({ error: "Não encontrado" });
  res.json(paraResposta(category));
}));

router.delete("/categories/:id", requirePermission("categories.write"), asyncHandler(async (req, res) => {
  const id = getParamString(req.params.id);
  const deleted = await storage.deleteCategory(workspaceDaRequisicao(req), parseInt(id));
  if (!deleted) return res.status(404).json({ error: "Não encontrado" });
  res.json({ success: true });
}));

router.get("/payment-methods", requirePermission("payment_methods.read"), asyncHandler(async (req, res) => {
  const methods = await storage.getPaymentMethods(workspaceDaRequisicao(req));
  res.json(paraResposta(methods));
}));

router.post("/payment-methods", requirePermission("payment_methods.write"), asyncHandler(async (req, res) => {
  const method = await storage.createPaymentMethod(workspaceDaRequisicao(req), req.body);
  res.json(paraResposta(method));
}));

router.patch("/payment-methods/:id", requirePermission("payment_methods.write"), asyncHandler(async (req, res) => {
  const id = getParamString(req.params.id);
  const method = await storage.updatePaymentMethod(workspaceDaRequisicao(req), parseInt(id), req.body);
  if (!method) return res.status(404).json({ error: "Não encontrado" });
  res.json(paraResposta(method));
}));

router.delete("/payment-methods/:id", requirePermission("payment_methods.write"), asyncHandler(async (req, res) => {
  const id = getParamString(req.params.id);
  const deleted = await storage.deletePaymentMethod(workspaceDaRequisicao(req), parseInt(id));
  if (!deleted) return res.status(404).json({ error: "Não encontrado" });
  res.json({ success: true });
}));

router.get("/transactions", requirePermission("transactions.read"), asyncHandler(async (req, res) => {
  const month = getQueryString(req.query.month);
  const categoryId = getQueryString(req.query.categoryId);
  const methodId = getQueryString(req.query.methodId);
  const type = getQueryString(req.query.type);
  const group = getQueryString(req.query.group);
  const transactions = await storage.getTransactions(workspaceDaRequisicao(req), {
    month,
    categoryId: categoryId ? parseInt(categoryId) : undefined,
    methodId: methodId ? parseInt(methodId) : undefined,
    type,
    group,
  });
  res.json(paraResposta(transactions));
}));

router.post("/transactions", requirePermission("transactions.write"), asyncHandler(async (req, res) => {
  const transaction = await storage.createTransaction(workspaceDaRequisicao(req), req.body);
  res.json(paraResposta(transaction));
}));

router.patch("/transactions/:id", requirePermission("transactions.write"), asyncHandler(async (req, res) => {
  const id = getParamString(req.params.id);
  const transaction = await storage.updateTransaction(workspaceDaRequisicao(req), parseInt(id), req.body);
  if (!transaction) return res.status(404).json({ error: "Não encontrado" });
  res.json(paraResposta(transaction));
}));

router.delete("/transactions/:id", requirePermission("transactions.write"), asyncHandler(async (req, res) => {
  const id = getParamString(req.params.id);
  const deleted = await storage.deleteTransaction(workspaceDaRequisicao(req), parseInt(id));
  if (!deleted) return res.status(404).json({ error: "Não encontrado" });
  res.json({ success: true });
}));

router.get("/recurrences", requirePermission("recurrences.read"), asyncHandler(async (req, res) => {
  const recurrences = await storage.getRecurrences(workspaceDaRequisicao(req));
  res.json(paraResposta(recurrences));
}));

router.post("/recurrences", requirePermission("recurrences.write"), asyncHandler(async (req, res) => {
  const recurrence = await storage.createRecurrence(workspaceDaRequisicao(req), req.body);
  res.json(paraResposta(recurrence));
}));

router.patch("/recurrences/:id", requirePermission("recurrences.write"), asyncHandler(async (req, res) => {
  const id = getParamString(req.params.id);
  const recurrence = await storage.updateRecurrence(workspaceDaRequisicao(req), parseInt(id), req.body);
  if (!recurrence) return res.status(404).json({ error: "Não encontrado" });
  res.json(paraResposta(recurrence));
}));

router.delete("/recurrences/:id", requirePermission("recurrences.write"), asyncHandler(async (req, res) => {
  const id = getParamString(req.params.id);
  const result = await storage.deleteRecurrence(workspaceDaRequisicao(req), parseInt(id));
  if (!result) return res.status(404).json({ error: "Não encontrado" });
  res.json({ success: true, ...result });
}));

router.post("/recurrences/generate", requirePermission("recurrences.write"), asyncHandler(async (req, res) => {
  const month = getQueryString(req.query.month);
  if (!month) return res.status(400).json({ error: "month é obrigatório" });
  const transactions = await storage.generateRecurrenceTransactions(workspaceDaRequisicao(req), month);
  res.json(paraResposta(transactions));
}));

router.get("/months/:month/summary", requirePermission("transactions.read"), asyncHandler(async (req, res) => {
  const month = getParamString(req.params.month);
  const summary = await storage.getMonthSummary(workspaceDaRequisicao(req), month);
  res.json({ month, ...summary });
}));

router.get("/months/:month/categories", requirePermission("transactions.read"), asyncHandler(async (req, res) => {
  const month = getParamString(req.params.month);
  const categorySpend = await storage.getCategorySpend(workspaceDaRequisicao(req), month);
  res.json(categorySpend);
}));

router.get("/months/:month/transactions", requirePermission("transactions.read"), asyncHandler(async (req, res) => {
  const month = getParamString(req.params.month);
  const group = getQueryString(req.query.group);
  const transactions = await storage.getTransactions(workspaceDaRequisicao(req), {
    month,
    group,
  });
  res.json(paraResposta(transactions));
}));

router.get("/years/:year/summary", requirePermission("transactions.read"), asyncHandler(async (req, res) => {
  const year = getParamString(req.params.year);
  const summary = await storage.getAnnualSummary(workspaceDaRequisicao(req), year);
  res.json(summary);
}));

router.get("/goals", requirePermission("goals.read"), asyncHandler(async (req, res) => {
  const goals = await storage.getGoals(workspaceDaRequisicao(req));
  res.json(paraResposta(goals));
}));

router.post("/goals", requirePermission("goals.write"), asyncHandler(async (req, res) => {
  const goal = await storage.createGoal(workspaceDaRequisicao(req), req.body);
  res.json(paraResposta(goal));
}));

router.patch("/goals/:id", requirePermission("goals.write"), asyncHandler(async (req, res) => {
  const id = getParamString(req.params.id);
  const goal = await storage.updateGoal(workspaceDaRequisicao(req), parseInt(id), req.body);
  if (!goal) return res.status(404).json({ error: "Não encontrado" });
  res.json(paraResposta(goal));
}));

router.delete("/goals/:id", requirePermission("goals.write"), asyncHandler(async (req, res) => {
  const id = getParamString(req.params.id);
  const deleted = await storage.deleteGoal(workspaceDaRequisicao(req), parseInt(id));
  if (!deleted) return res.status(404).json({ error: "Não encontrado" });
  res.json({ success: true });
}));

router.get("/goals/:id/contributions", requirePermission("goals.read"), asyncHandler(async (req, res) => {
  const id = getParamString(req.params.id);
  const contributions = await storage.getGoalContributions(workspaceDaRequisicao(req), parseInt(id));
  if (!contributions) return res.status(404).json({ error: "Não encontrado" });
  res.json(contributions);
}));

router.post("/goals/:id/contributions", requirePermission("goals.write"), asyncHandler(async (req, res) => {
  const id = getParamString(req.params.id);
  const contribution = await storage.createGoalContribution(workspaceDaRequisicao(req), parseInt(id), req.body);
  if (!contribution) return res.status(404).json({ error: "Não encontrado" });
  res.json(contribution);
}));

router.delete("/goal-contributions/:id", requirePermission("goals.write"), asyncHandler(async (req, res) => {
  const id = getParamString(req.params.id);
  const deleted = await storage.deleteGoalContribution(workspaceDaRequisicao(req), parseInt(id));
  if (!deleted) return res.status(404).json({ error: "Não encontrado" });
  res.json({ success: true });
}));

router.get("/reserve", requirePermission("reserve.read"), asyncHandler(async (req, res) => {
  const reserve = await storage.getReserve(workspaceDaRequisicao(req));
  if (!reserve) return res.status(404).json({ error: "Reserva não encontrada" });
  res.json(paraResposta(reserve));
}));

router.post("/reserve", requirePermission("reserve.write"), asyncHandler(async (req, res) => {
  const reserve = await storage.createReserve(workspaceDaRequisicao(req), req.body);
  res.json(paraResposta(reserve));
}));

router.patch("/reserve/:id", requirePermission("reserve.write"), asyncHandler(async (req, res) => {
  const id = getParamString(req.params.id);
  const reserve = await storage.updateReserve(workspaceDaRequisicao(req), parseInt(id), req.body);
  if (!reserve) return res.status(404).json({ error: "Não encontrado" });
  res.json(paraResposta(reserve));
}));

router.delete("/reserve/:id", requirePermission("reserve.write"), asyncHandler(async (req, res) => {
  const id = getParamString(req.params.id);
  const deleted = await storage.deleteReserve(workspaceDaRequisicao(req), parseInt(id));
  if (!deleted) return res.status(404).json({ error: "Não encontrado" });
  res.json({ success: true });
}));

router.get("/reserve/contributions", requirePermission("reserve.read"), asyncHandler(async (req, res) => {
  const contributions = await storage.getReserveContributions(workspaceDaRequisicao(req));
  res.json(contributions);
}));

router.post("/reserve/contributions", requirePermission("reserve.write"), asyncHandler(async (req, res) => {
  const workspaceId = workspaceDaRequisicao(req);
  let reserve = await storage.getReserve(workspaceId);
  if (!reserve) {
    reserve = { ...(await storage.createReserve(workspaceId, { name: "Reserva de Emergencia" })), currentCents: 0 };
  }
  const contribution = await storage.createReserveContribution(workspaceId, reserve.id, req.body);
  if (!contribution) return res.status(404).json({ error: "Reserva não encontrada" });
  res.json(contribution);
}));

router.delete("/reserve-contributions/:id", requirePermission("reserve.write"), asyncHandler(async (req, res) => {
  const id = getParamString(req.params.id);
  const deleted = await storage.deleteReserveContribution(workspaceDaRequisicao(req), parseInt(id));
  if (!deleted) return res.status(404).json({ error: "Não encontrado" });
  res.json({ success: true });
}));

router.get("/investments", requirePermission("investments.read"), asyncHandler(async (req, res) => {
  const investments = await storage.getInvestments(workspaceDaRequisicao(req));
  res.json(paraResposta(investments));
}));

router.post("/investments", requirePermission("investments.write"), asyncHandler(async (req, res) => {
  const investment = await storage.createInvestment(workspaceDaRequisicao(req), req.body);
  res.json(paraResposta(investment));
}));

router.patch("/investments/:id", requirePermission("investments.write"), asyncHandler(async (req, res) => {
  const id = getParamString(req.params.id);
  const investment = await storage.updateInvestment(workspaceDaRequisicao(req), parseInt(id), req.body);
  if (!investment) return res.status(404).json({ error: "Não encontrado" });
  res.json(paraResposta(investment));
}));

router.delete("/investments/:id", requirePermission("investments.write"), asyncHandler(async (req, res) => {
  const id = getParamString(req.params.id);
  const deleted = await storage.deleteInvestment(workspaceDaRequisicao(req), parseInt(id));
  if (!deleted) return res.status(404).json({ error: "Não encontrado" });
  res.json({ success: true });
}));

router.get("/investments/:id/contributions", requirePermission("investments.read"), asyncHandler(async (req, res) => {
  const id = getParamString(req.params.id);
  const contributions = await storage.getInvestmentContributions(workspaceDaRequisicao(req), parseInt(id));
  if (!contributions) return res.status(404).json({ error: "Não encontrado" });
  res.json(contributions);
}));

router.post("/investments/:id/contributions", requirePermission("investments.write"), asyncHandler(async (req, res) => {
  const id = getParamString(req.params.id);
  const contribution = await storage.createInvestmentContribution(workspaceDaRequisicao(req), parseInt(id), req.body);
  if (!contribution) return res.status(404).json({ error: "Não encontrado" });
  res.json(contribution);
}));

router.delete("/investment-contributions/:id", requirePermission("investments.write"), asyncHandler(async (req, res) => {
  const id = getParamString(req.params.id);
  const deleted = await storage.deleteInvestmentContribution(workspaceDaRequisicao(req), parseInt(id));
  if (!deleted) return res.status(404).json({ error: "Não encontrado" });
  res.json({ success: true });
}));

export default router;
