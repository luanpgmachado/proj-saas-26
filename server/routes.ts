import { Router, Request, Response, NextFunction } from "express";
import { storage } from "./storage";
import type { ParsedQs } from "qs";
import rateLimit from "express-rate-limit";
import { requireAuth, requireAccessManage, ERRO_BLOQUEADO, estaBloqueado } from "./auth";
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
import type { User } from "@shared/schema";
import type { MembroDoWorkspace } from "./storage";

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
    res.json(toAuthUser(user));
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
  res.json(toAuthUser(req.authUser!));
}));

// Login por token (PWA e app), DEV-436. Contrato em docs/canonicos/API_CONTRACT.md.
// `workspace` e `permissions` do AuthUser chegam com a DEV-443 (grupos e permissoes).
function toAuthUser(user: User) {
  return { id: user.id, email: user.email, name: user.name, isAdmin: user.isAdmin, status: user.status };
}

function sendTokenPair(res: Response, user: User, refresh: { refreshToken: string; expiresAt: Date }) {
  const access = createAccessToken(user.id);
  res.setHeader("Cache-Control", "no-store");
  res.json({
    accessToken: access.token,
    accessTokenExpiresAt: access.expiresAt.toISOString(),
    refreshToken: refresh.refreshToken,
    refreshTokenExpiresAt: refresh.expiresAt.toISOString(),
    user: toAuthUser(user),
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
  sendTokenPair(res, user, refresh);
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
  sendTokenPair(res, user, rotacao);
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

router.get("/auth/invites/:token", asyncHandler(async (req, res) => {
  const rawToken = getParamString(req.params.token);
  const found = await storage.getTokenByHash(hashToken(rawToken), "invite");
  if (!found || found.usedAt || isExpired(found.expiresAt)) {
    return res.status(400).json({ error: "Convite inválido ou expirado" });
  }
  res.json({ email: found.email });
}));

router.post("/auth/invites/:token/redeem", asyncHandler(async (req, res) => {
  const rawToken = getParamString(req.params.token);
  const { name, senha } = req.body ?? {};
  if (typeof name !== "string" || !name.trim() || typeof senha !== "string" || !senha) {
    return res.status(400).json({ error: "nome e senha são obrigatórios" });
  }

  const found = await storage.getTokenByHash(hashToken(rawToken), "invite");
  if (!found || found.usedAt || isExpired(found.expiresAt)) {
    return res.status(400).json({ error: "Convite inválido ou expirado" });
  }

  const existente = await storage.getUserByEmail(found.email);
  if (existente) {
    return res.status(400).json({ error: "Já existe conta com esse email" });
  }

  const passwordHash = await hashPassword(senha);
  const user = await storage.createUser({ email: found.email, passwordHash, name: name.trim() });
  await storage.markTokenUsed(found.id);
  await storage.markInviteTokensUsedForEmail(found.email);
  await storage.registrarLogin(user.id);

  req.session.regenerate((err) => {
    if (err) return res.status(500).json({ error: "Erro ao iniciar sessao" });
    req.session.userId = user.id;
    res.json(toAuthUser(user));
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

// ---- Acessos (DEV-445). Contrato em docs/canonicos/API_CONTRACT.md, secao "Acessos". ----
// Toda rota exige `access.manage` (ponte ate a DEV-443: admin da plataforma) e atua so
// no workspace de quem chama: usuario de outro workspace responde 404.
router.use("/admin", requireAccessManage, resolverWorkspace);

const USUARIO_NAO_ENCONTRADO = { error: "Usuário não encontrado" };
const EMAIL_VALIDO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// `groupIds` do AdminUser chega com a DEV-443 (grupos de acesso).
function toAdminUser(m: MembroDoWorkspace) {
  return {
    id: m.id,
    email: m.email,
    name: m.name,
    isAdmin: m.isAdmin,
    status: m.status,
    lastLoginAt: m.lastLoginAt,
    role: m.role,
    createdAt: m.createdAt,
  };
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
  const membros = await storage.getMembrosDoWorkspace(workspaceDaRequisicao(req));
  res.json(membros.map(toAdminUser));
}));

// Convites pendentes do workspace. `groupId` chega com a DEV-443.
router.get("/admin/invites", asyncHandler(async (req, res) => {
  const convites = await storage.getConvitesPendentes(workspaceDaRequisicao(req));
  res.json(convites.map((c) => ({ email: c.email, expiresAt: c.expiresAt, createdAt: c.createdAt })));
}));

router.post("/admin/users/invite", asyncHandler(async (req, res) => {
  const { email, newWorkspaceName } = req.body ?? {};
  if (typeof email !== "string" || !email.trim()) {
    return res.status(400).json({ error: "email é obrigatório" });
  }
  // Convite para workspace novo depende do convite com workspace de destino (DEV-443).
  if (newWorkspaceName !== undefined) {
    return res.status(400).json({ error: "Convite para um workspace novo ainda não está disponível." });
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
  });

  try {
    await sendInviteEmail(emailNormalizado, rawToken);
  } catch (err) {
    console.error("Erro ao enviar email de convite:", err);
    return res.status(502).json({ error: "Convite criado mas falhou ao enviar o email. Tente convidar de novo." });
  }
  await auditar(req, "user.invited", "invite", null, { email: emailNormalizado });
  res.json({ success: true });
}));

router.patch("/admin/users/:id", asyncHandler(async (req, res) => {
  const alvo = await membroAlvo(req);
  if (!alvo) return res.status(404).json(USUARIO_NAO_ENCONTRADO);

  const { name, email, isAdmin, role, groupIds } = req.body ?? {};
  if (groupIds !== undefined) {
    return res.status(400).json({ error: "Grupos de acesso ainda não estão disponíveis." });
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
    const novoEmail = email.trim().toLowerCase();
    if (await storage.emailEmUsoPorOutro(novoEmail, alvo.id)) {
      return res.status(400).json({ error: "Já existe conta com esse email" });
    }
    patch.email = novoEmail;
    mudancas.email = { de: alvo.email, para: novoEmail };
  }
  if (typeof isAdmin === "boolean" && isAdmin !== alvo.isAdmin) {
    // Admin nao tira de si mesmo o acesso de admin (o workspace nunca fica sem admin).
    if (alvo.id === req.userId && isAdmin === false) {
      return res.status(400).json({ error: "Você não pode remover seu próprio acesso de admin" });
    }
    patch.isAdmin = isAdmin;
    mudancas.isAdmin = { de: alvo.isAdmin, para: isAdmin };
  }
  if (role !== undefined && role !== alvo.role) {
    if (alvo.role === "owner") {
      const membros = await storage.getMembrosDoWorkspace(workspaceDaRequisicao(req));
      if (membros.filter((m) => m.role === "owner").length <= 1) {
        return res.status(400).json({ error: "O workspace precisa de ao menos um dono. Passe a posse para outra pessoa antes." });
      }
    }
    mudancas.role = { de: alvo.role, para: role };
  }

  if (Object.keys(mudancas).length === 0) {
    return res.json(toAdminUser(alvo));
  }
  if (Object.keys(patch).length > 0) await storage.updateUser(alvo.id, patch);
  if (mudancas.role) await storage.setRoleNoWorkspace(workspaceDaRequisicao(req), alvo.id, role);

  await auditar(req, "user.updated", "user", alvo.id, { mudancas });
  const atualizado = await storage.getMembroDoWorkspace(workspaceDaRequisicao(req), alvo.id);
  res.json(toAdminUser(atualizado!));
}));

// Bloquear: status blocked, derruba as sessoes web e revoga os refresh tokens. O access
// token que ainda nao expirou para de valer porque requireAuth confere o status.
router.post("/admin/users/:id/block", asyncHandler(async (req, res) => {
  const alvo = await membroAlvo(req);
  if (!alvo) return res.status(404).json(USUARIO_NAO_ENCONTRADO);
  if (alvo.id === req.userId) {
    return res.status(400).json({ error: "Você não pode bloquear a si mesmo" });
  }

  if (alvo.status !== "blocked") {
    await storage.setUserStatus(alvo.id, "blocked");
    await auditar(req, "user.blocked", "user", alvo.id, { email: alvo.email });
  }
  await storage.deleteSessionsForUser(alvo.id);
  await revokeAllRefreshTokensForUser(alvo.id);

  res.json(toAdminUser({ ...alvo, status: "blocked" }));
}));

router.post("/admin/users/:id/unblock", asyncHandler(async (req, res) => {
  const alvo = await membroAlvo(req);
  if (!alvo) return res.status(404).json(USUARIO_NAO_ENCONTRADO);

  if (alvo.status !== "active") {
    await storage.setUserStatus(alvo.id, "active");
    await auditar(req, "user.unblocked", "user", alvo.id, { email: alvo.email });
  }
  res.json(toAdminUser({ ...alvo, status: "active" }));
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
  if (alvo.role === "owner") {
    const membros = await storage.getMembrosDoWorkspace(workspaceDaRequisicao(req));
    if (membros.filter((m) => m.role === "owner").length <= 1) {
      return res.status(400).json({ error: "O workspace precisa de ao menos um dono. Passe a posse para outra pessoa antes." });
    }
  }

  await storage.deleteSessionsForUser(alvo.id);
  await revokeAllRefreshTokensForUser(alvo.id);
  const deleted = await storage.deleteUser(alvo.id);
  if (!deleted) return res.status(404).json(USUARIO_NAO_ENCONTRADO);
  await storage.markInviteTokensUsedForEmail(alvo.email);
  await auditar(req, "user.deleted", "user", alvo.id, { email: alvo.email, name: alvo.name });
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

router.get("/categories", asyncHandler(async (req, res) => {
  const categories = await storage.getCategories(workspaceDaRequisicao(req));
  res.json(paraResposta(categories));
}));

router.post("/categories", asyncHandler(async (req, res) => {
  const category = await storage.createCategory(workspaceDaRequisicao(req), req.body);
  res.json(paraResposta(category));
}));

router.patch("/categories/:id", asyncHandler(async (req, res) => {
  const id = getParamString(req.params.id);
  const category = await storage.updateCategory(workspaceDaRequisicao(req), parseInt(id), req.body);
  if (!category) return res.status(404).json({ error: "Não encontrado" });
  res.json(paraResposta(category));
}));

router.delete("/categories/:id", asyncHandler(async (req, res) => {
  const id = getParamString(req.params.id);
  const deleted = await storage.deleteCategory(workspaceDaRequisicao(req), parseInt(id));
  if (!deleted) return res.status(404).json({ error: "Não encontrado" });
  res.json({ success: true });
}));

router.get("/payment-methods", asyncHandler(async (req, res) => {
  const methods = await storage.getPaymentMethods(workspaceDaRequisicao(req));
  res.json(paraResposta(methods));
}));

router.post("/payment-methods", asyncHandler(async (req, res) => {
  const method = await storage.createPaymentMethod(workspaceDaRequisicao(req), req.body);
  res.json(paraResposta(method));
}));

router.patch("/payment-methods/:id", asyncHandler(async (req, res) => {
  const id = getParamString(req.params.id);
  const method = await storage.updatePaymentMethod(workspaceDaRequisicao(req), parseInt(id), req.body);
  if (!method) return res.status(404).json({ error: "Não encontrado" });
  res.json(paraResposta(method));
}));

router.delete("/payment-methods/:id", asyncHandler(async (req, res) => {
  const id = getParamString(req.params.id);
  const deleted = await storage.deletePaymentMethod(workspaceDaRequisicao(req), parseInt(id));
  if (!deleted) return res.status(404).json({ error: "Não encontrado" });
  res.json({ success: true });
}));

router.get("/transactions", asyncHandler(async (req, res) => {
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

router.post("/transactions", asyncHandler(async (req, res) => {
  const transaction = await storage.createTransaction(workspaceDaRequisicao(req), req.body);
  res.json(paraResposta(transaction));
}));

router.patch("/transactions/:id", asyncHandler(async (req, res) => {
  const id = getParamString(req.params.id);
  const transaction = await storage.updateTransaction(workspaceDaRequisicao(req), parseInt(id), req.body);
  if (!transaction) return res.status(404).json({ error: "Não encontrado" });
  res.json(paraResposta(transaction));
}));

router.delete("/transactions/:id", asyncHandler(async (req, res) => {
  const id = getParamString(req.params.id);
  const deleted = await storage.deleteTransaction(workspaceDaRequisicao(req), parseInt(id));
  if (!deleted) return res.status(404).json({ error: "Não encontrado" });
  res.json({ success: true });
}));

router.get("/recurrences", asyncHandler(async (req, res) => {
  const recurrences = await storage.getRecurrences(workspaceDaRequisicao(req));
  res.json(paraResposta(recurrences));
}));

router.post("/recurrences", asyncHandler(async (req, res) => {
  const recurrence = await storage.createRecurrence(workspaceDaRequisicao(req), req.body);
  res.json(paraResposta(recurrence));
}));

router.patch("/recurrences/:id", asyncHandler(async (req, res) => {
  const id = getParamString(req.params.id);
  const recurrence = await storage.updateRecurrence(workspaceDaRequisicao(req), parseInt(id), req.body);
  if (!recurrence) return res.status(404).json({ error: "Não encontrado" });
  res.json(paraResposta(recurrence));
}));

router.delete("/recurrences/:id", asyncHandler(async (req, res) => {
  const id = getParamString(req.params.id);
  const result = await storage.deleteRecurrence(workspaceDaRequisicao(req), parseInt(id));
  if (!result) return res.status(404).json({ error: "Não encontrado" });
  res.json({ success: true, ...result });
}));

router.post("/recurrences/generate", asyncHandler(async (req, res) => {
  const month = getQueryString(req.query.month);
  if (!month) return res.status(400).json({ error: "month é obrigatório" });
  const transactions = await storage.generateRecurrenceTransactions(workspaceDaRequisicao(req), month);
  res.json(paraResposta(transactions));
}));

router.get("/months/:month/summary", asyncHandler(async (req, res) => {
  const month = getParamString(req.params.month);
  const summary = await storage.getMonthSummary(workspaceDaRequisicao(req), month);
  res.json({ month, ...summary });
}));

router.get("/months/:month/categories", asyncHandler(async (req, res) => {
  const month = getParamString(req.params.month);
  const categorySpend = await storage.getCategorySpend(workspaceDaRequisicao(req), month);
  res.json(categorySpend);
}));

router.get("/months/:month/transactions", asyncHandler(async (req, res) => {
  const month = getParamString(req.params.month);
  const group = getQueryString(req.query.group);
  const transactions = await storage.getTransactions(workspaceDaRequisicao(req), {
    month,
    group,
  });
  res.json(paraResposta(transactions));
}));

router.get("/years/:year/summary", asyncHandler(async (req, res) => {
  const year = getParamString(req.params.year);
  const summary = await storage.getAnnualSummary(workspaceDaRequisicao(req), year);
  res.json(summary);
}));

router.get("/goals", asyncHandler(async (req, res) => {
  const goals = await storage.getGoals(workspaceDaRequisicao(req));
  res.json(paraResposta(goals));
}));

router.post("/goals", asyncHandler(async (req, res) => {
  const goal = await storage.createGoal(workspaceDaRequisicao(req), req.body);
  res.json(paraResposta(goal));
}));

router.patch("/goals/:id", asyncHandler(async (req, res) => {
  const id = getParamString(req.params.id);
  const goal = await storage.updateGoal(workspaceDaRequisicao(req), parseInt(id), req.body);
  if (!goal) return res.status(404).json({ error: "Não encontrado" });
  res.json(paraResposta(goal));
}));

router.delete("/goals/:id", asyncHandler(async (req, res) => {
  const id = getParamString(req.params.id);
  const deleted = await storage.deleteGoal(workspaceDaRequisicao(req), parseInt(id));
  if (!deleted) return res.status(404).json({ error: "Não encontrado" });
  res.json({ success: true });
}));

router.get("/goals/:id/contributions", asyncHandler(async (req, res) => {
  const id = getParamString(req.params.id);
  const contributions = await storage.getGoalContributions(workspaceDaRequisicao(req), parseInt(id));
  if (!contributions) return res.status(404).json({ error: "Não encontrado" });
  res.json(contributions);
}));

router.post("/goals/:id/contributions", asyncHandler(async (req, res) => {
  const id = getParamString(req.params.id);
  const contribution = await storage.createGoalContribution(workspaceDaRequisicao(req), parseInt(id), req.body);
  if (!contribution) return res.status(404).json({ error: "Não encontrado" });
  res.json(contribution);
}));

router.delete("/goal-contributions/:id", asyncHandler(async (req, res) => {
  const id = getParamString(req.params.id);
  const deleted = await storage.deleteGoalContribution(workspaceDaRequisicao(req), parseInt(id));
  if (!deleted) return res.status(404).json({ error: "Não encontrado" });
  res.json({ success: true });
}));

router.get("/reserve", asyncHandler(async (req, res) => {
  const reserve = await storage.getReserve(workspaceDaRequisicao(req));
  if (!reserve) return res.status(404).json({ error: "Reserva não encontrada" });
  res.json(paraResposta(reserve));
}));

router.post("/reserve", asyncHandler(async (req, res) => {
  const reserve = await storage.createReserve(workspaceDaRequisicao(req), req.body);
  res.json(paraResposta(reserve));
}));

router.patch("/reserve/:id", asyncHandler(async (req, res) => {
  const id = getParamString(req.params.id);
  const reserve = await storage.updateReserve(workspaceDaRequisicao(req), parseInt(id), req.body);
  if (!reserve) return res.status(404).json({ error: "Não encontrado" });
  res.json(paraResposta(reserve));
}));

router.delete("/reserve/:id", asyncHandler(async (req, res) => {
  const id = getParamString(req.params.id);
  const deleted = await storage.deleteReserve(workspaceDaRequisicao(req), parseInt(id));
  if (!deleted) return res.status(404).json({ error: "Não encontrado" });
  res.json({ success: true });
}));

router.get("/reserve/contributions", asyncHandler(async (req, res) => {
  const contributions = await storage.getReserveContributions(workspaceDaRequisicao(req));
  res.json(contributions);
}));

router.post("/reserve/contributions", asyncHandler(async (req, res) => {
  const workspaceId = workspaceDaRequisicao(req);
  let reserve = await storage.getReserve(workspaceId);
  if (!reserve) {
    reserve = { ...(await storage.createReserve(workspaceId, { name: "Reserva de Emergencia" })), currentCents: 0 };
  }
  const contribution = await storage.createReserveContribution(workspaceId, reserve.id, req.body);
  if (!contribution) return res.status(404).json({ error: "Reserva não encontrada" });
  res.json(contribution);
}));

router.delete("/reserve-contributions/:id", asyncHandler(async (req, res) => {
  const id = getParamString(req.params.id);
  const deleted = await storage.deleteReserveContribution(workspaceDaRequisicao(req), parseInt(id));
  if (!deleted) return res.status(404).json({ error: "Não encontrado" });
  res.json({ success: true });
}));

router.get("/investments", asyncHandler(async (req, res) => {
  const investments = await storage.getInvestments(workspaceDaRequisicao(req));
  res.json(paraResposta(investments));
}));

router.post("/investments", asyncHandler(async (req, res) => {
  const investment = await storage.createInvestment(workspaceDaRequisicao(req), req.body);
  res.json(paraResposta(investment));
}));

router.patch("/investments/:id", asyncHandler(async (req, res) => {
  const id = getParamString(req.params.id);
  const investment = await storage.updateInvestment(workspaceDaRequisicao(req), parseInt(id), req.body);
  if (!investment) return res.status(404).json({ error: "Não encontrado" });
  res.json(paraResposta(investment));
}));

router.delete("/investments/:id", asyncHandler(async (req, res) => {
  const id = getParamString(req.params.id);
  const deleted = await storage.deleteInvestment(workspaceDaRequisicao(req), parseInt(id));
  if (!deleted) return res.status(404).json({ error: "Não encontrado" });
  res.json({ success: true });
}));

router.get("/investments/:id/contributions", asyncHandler(async (req, res) => {
  const id = getParamString(req.params.id);
  const contributions = await storage.getInvestmentContributions(workspaceDaRequisicao(req), parseInt(id));
  if (!contributions) return res.status(404).json({ error: "Não encontrado" });
  res.json(contributions);
}));

router.post("/investments/:id/contributions", asyncHandler(async (req, res) => {
  const id = getParamString(req.params.id);
  const contribution = await storage.createInvestmentContribution(workspaceDaRequisicao(req), parseInt(id), req.body);
  if (!contribution) return res.status(404).json({ error: "Não encontrado" });
  res.json(contribution);
}));

router.delete("/investment-contributions/:id", asyncHandler(async (req, res) => {
  const id = getParamString(req.params.id);
  const deleted = await storage.deleteInvestmentContribution(workspaceDaRequisicao(req), parseInt(id));
  if (!deleted) return res.status(404).json({ error: "Não encontrado" });
  res.json({ success: true });
}));

export default router;
