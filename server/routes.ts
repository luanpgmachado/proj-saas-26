import { Router, Request, Response, NextFunction } from "express";
import { storage } from "./storage";
import type { ParsedQs } from "qs";
import rateLimit from "express-rate-limit";
import { requireAuth, requireAdmin } from "./auth";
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

  req.session.regenerate((err) => {
    if (err) return res.status(500).json({ error: "Erro ao iniciar sessao" });
    req.session.userId = user.id;
    res.json({ id: user.id, email: user.email, name: user.name, isAdmin: user.isAdmin });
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
  const user = await storage.getUserById(req.userId!);
  if (!user) return res.status(401).json({ error: "Não autenticado" });
  res.json(toAuthUser(user));
}));

// Login por token (PWA e app), DEV-436. Contrato em docs/canonicos/API_CONTRACT.md.
function toAuthUser(user: User) {
  return { id: user.id, email: user.email, name: user.name, isAdmin: user.isAdmin };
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

  req.session.regenerate((err) => {
    if (err) return res.status(500).json({ error: "Erro ao iniciar sessao" });
    req.session.userId = user.id;
    res.json({ id: user.id, email: user.email, name: user.name, isAdmin: user.isAdmin });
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

router.get("/admin/users", requireAdmin, asyncHandler(async (req, res) => {
  const usuarios = await storage.getUsers();
  res.json(usuarios.map((u) => ({ id: u.id, email: u.email, name: u.name, isAdmin: u.isAdmin })));
}));

router.post("/admin/users/invite", requireAdmin, asyncHandler(async (req, res) => {
  const { email } = req.body ?? {};
  if (typeof email !== "string" || !email.trim()) {
    return res.status(400).json({ error: "email é obrigatório" });
  }

  const emailNormalizado = email.trim().toLowerCase();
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
  res.json({ success: true });
}));

router.patch("/admin/users/:id", requireAdmin, asyncHandler(async (req, res) => {
  const id = parseInt(getParamString(req.params.id));
  const { name, isAdmin } = req.body ?? {};

  if (id === req.userId && isAdmin === false) {
    return res.status(400).json({ error: "Você não pode remover seu próprio acesso de admin" });
  }

  const patch: { name?: string; isAdmin?: boolean } = {};
  if (typeof name === "string" && name.trim()) patch.name = name.trim();
  if (typeof isAdmin === "boolean") patch.isAdmin = isAdmin;

  const updated = await storage.updateUser(id, patch);
  if (!updated) return res.status(404).json({ error: "Usuário não encontrado" });
  res.json({ id: updated.id, email: updated.email, name: updated.name, isAdmin: updated.isAdmin });
}));

router.delete("/admin/users/:id", requireAdmin, asyncHandler(async (req, res) => {
  const id = parseInt(getParamString(req.params.id));
  if (id === req.userId) {
    return res.status(400).json({ error: "Você não pode deletar a própria conta" });
  }

  const alvo = await storage.getUserById(id);
  if (!alvo) return res.status(404).json({ error: "Usuário não encontrado" });

  const deleted = await storage.deleteUser(id);
  if (!deleted) return res.status(404).json({ error: "Usuário não encontrado" });
  await storage.deleteSessionsForUser(id);
  await storage.markInviteTokensUsedForEmail(alvo.email);
  res.json({ success: true });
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
