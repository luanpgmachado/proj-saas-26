const API_BASE = "/api";

/** AuthUser do contrato (docs/canonicos/API_CONTRACT.md). */
export type UsuarioLogado = {
  id: number;
  email: string;
  name: string;
  isAdmin: boolean;
  status: "active" | "blocked";
  workspace: { id: number; name: string } | null;
  permissions: string[];
};

export type UsuarioAdmin = {
  id: number;
  email: string;
  name: string;
  isAdmin: boolean;
  status: "active" | "blocked";
  lastLoginAt: string | null;
  role: "owner" | "member";
  groupIds: number[];
  createdAt: string;
};

export type ConvitePendente = { email: string; groupId: number | null; expiresAt: string; createdAt: string };

export type GrupoDeAcesso = { id: number; name: string; isSystem: boolean; permissions: string[]; memberCount: number };

export type EntradaAuditoria = {
  id: number;
  createdAt: string;
  actor: { id: number; name: string | null } | null;
  action: string;
  targetType: "user" | "group" | "invite" | "workspace";
  targetId: string | null;
  metadata: Record<string, any> | null;
};

export const MENSAGEM_BLOQUEIO = "Acesso bloqueado. Fale com o administrador.";

// `motivo` vem so quando a API explica a saida (usuario bloqueado); o login mostra o texto.
let onUnauthorized: ((motivo?: string) => void) | null = null;

export function setUnauthorizedHandler(handler: ((motivo?: string) => void) | null) {
  onUnauthorized = handler;
}

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_BASE}${url}`, {
      ...options,
      headers: {
        "Content-Type": "application/json",
        ...options?.headers,
      },
    });
  } catch {
    // Sem rede ou servidor fora do ar: dizer o que fazer em vez de "Failed to fetch".
    throw new Error("Sem conexão com o servidor. Confira a internet e tente de novo.");
  }
  const text = await res.text();
  if (!res.ok) {
    let message =
      res.status >= 500
        ? "Algo deu errado do nosso lado. Tente de novo em instantes."
        : res.status === 404
          ? "Não encontrei o que você procurou."
          : "Não foi possível concluir. Tente de novo.";
    try {
      const parsed = text ? JSON.parse(text) : null;
      if (parsed?.error) message = parsed.error;
    } catch {
      // ignore parse errors
    }
    const err = new Error(message) as any;
    err.status = res.status;
    err.body = text;
    // Sem sessao, ou usuario bloqueado no meio do uso: volta ao login.
    if (res.status === 403 && message === MENSAGEM_BLOQUEIO) {
      onUnauthorized?.(message);
    } else if (res.status === 401) {
      onUnauthorized?.();
    }
    throw err;
  }
  return text ? JSON.parse(text) : (null as any);
}

export const api = {
  login: (email: string, senha: string) =>
    request<UsuarioLogado>("/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, senha }),
    }),
  logout: () => request<{ success: boolean }>("/auth/logout", { method: "POST" }),
  me: () => request<UsuarioLogado>("/auth/me"),
  // Acessos (somente access.manage)
  createInvite: (data: { email: string; groupId?: number; newWorkspaceName?: string }) =>
    request<{ success: boolean }>("/admin/users/invite", { method: "POST", body: JSON.stringify(data) }),
  getUsers: () => request<UsuarioAdmin[]>("/admin/users"),
  getInvites: () => request<ConvitePendente[]>("/admin/invites"),
  updateUser: (
    id: number,
    data: { name?: string; email?: string; groupIds?: number[]; role?: "owner" | "member"; isAdmin?: boolean },
  ) => request<UsuarioAdmin>(`/admin/users/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
  blockUser: (id: number) => request<UsuarioAdmin>(`/admin/users/${id}/block`, { method: "POST" }),
  unblockUser: (id: number) => request<UsuarioAdmin>(`/admin/users/${id}/unblock`, { method: "POST" }),
  sendPasswordReset: (id: number) => request<{ success: boolean }>(`/admin/users/${id}/reset-password`, { method: "POST" }),
  deleteUser: (id: number) => request<{ success: boolean }>(`/admin/users/${id}`, { method: "DELETE" }),
  getPermissionCatalog: () => request<string[]>("/admin/permissions"),
  getGroups: () => request<GrupoDeAcesso[]>("/admin/groups"),
  createGroup: (data: { name: string; permissions: string[] }) =>
    request<GrupoDeAcesso>("/admin/groups", { method: "POST", body: JSON.stringify(data) }),
  updateGroup: (id: number, data: { name?: string; permissions?: string[] }) =>
    request<GrupoDeAcesso>(`/admin/groups/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
  deleteGroup: (id: number) => request<{ success: boolean }>(`/admin/groups/${id}`, { method: "DELETE" }),
  getAudit: (params: { limit?: number; before?: number } = {}) => {
    const query = new URLSearchParams();
    if (params.limit) query.set("limit", String(params.limit));
    if (params.before) query.set("before", String(params.before));
    const qs = query.toString();
    return request<EntradaAuditoria[]>(`/admin/audit${qs ? `?${qs}` : ""}`);
  },
  getInvite: (token: string) => request<{ email: string; workspaceName: string }>(`/auth/invites/${token}`),
  redeemInvite: (token: string, name: string, senha: string) =>
    request<UsuarioLogado>(`/auth/invites/${token}/redeem`, {
      method: "POST",
      body: JSON.stringify({ name, senha }),
    }),
  forgotPassword: (email: string) => request<{ message: string }>("/auth/forgot-password", { method: "POST", body: JSON.stringify({ email }) }),
  getResetPassword: (token: string) => request<{ valid: boolean }>(`/auth/reset-password/${token}`),
  resetPassword: (token: string, senha: string) =>
    request<{ success: boolean }>(`/auth/reset-password/${token}`, { method: "POST", body: JSON.stringify({ senha }) }),
  getMonthSummary: (month: string) => request<any>(`/months/${month}/summary`),
  getCategorySpend: (month: string) => request<any[]>(`/months/${month}/categories`),
  getTransactions: (params: Record<string, string>) => {
    const query = new URLSearchParams(params).toString();
    return request<any[]>(`/transactions?${query}`);
  },
  createTransaction: (data: any) => request<any>("/transactions", { method: "POST", body: JSON.stringify(data) }),
  updateTransaction: (id: number, data: any) => request<any>(`/transactions/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
  deleteTransaction: (id: number) => request<any>(`/transactions/${id}`, { method: "DELETE" }),
  getRecurrences: () => request<any[]>("/recurrences"),
  createRecurrence: (data: any) => request<any>("/recurrences", { method: "POST", body: JSON.stringify(data) }),
  updateRecurrence: (id: number, data: any) => request<any>(`/recurrences/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
  deleteRecurrence: (id: number) => request<any>(`/recurrences/${id}`, { method: "DELETE" }),
  generateRecurrences: (month: string) => request<any[]>(`/recurrences/generate?month=${month}`, { method: "POST" }),
  getCategories: () => request<any[]>("/categories"),
  createCategory: (data: any) => request<any>("/categories", { method: "POST", body: JSON.stringify(data) }),
  updateCategory: (id: number, data: any) => request<any>(`/categories/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
  deleteCategory: (id: number) => request<any>(`/categories/${id}`, { method: "DELETE" }),
  getPaymentMethods: () => request<any[]>("/payment-methods"),
  createPaymentMethod: (data: any) => request<any>("/payment-methods", { method: "POST", body: JSON.stringify(data) }),
  updatePaymentMethod: (id: number, data: any) => request<any>(`/payment-methods/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
  deletePaymentMethod: (id: number) => request<any>(`/payment-methods/${id}`, { method: "DELETE" }),
  getAnnualSummary: (year: string) => request<any[]>(`/years/${year}/summary`),
  getGoals: () => request<any[]>("/goals"),
  createGoal: (data: any) => request<any>("/goals", { method: "POST", body: JSON.stringify(data) }),
  updateGoal: (id: number, data: any) => request<any>(`/goals/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
  deleteGoal: (id: number) => request<any>(`/goals/${id}`, { method: "DELETE" }),
  getGoalContributions: (id: number) => request<any[]>(`/goals/${id}/contributions`),
  createGoalContribution: (id: number, data: any) => request<any>(`/goals/${id}/contributions`, { method: "POST", body: JSON.stringify(data) }),
  deleteGoalContribution: (id: number) => request<any>(`/goal-contributions/${id}`, { method: "DELETE" }),
  getReserve: () => request<any>("/reserve"),
  createReserve: (data: any) => request<any>("/reserve", { method: "POST", body: JSON.stringify(data) }),
  updateReserve: (id: number, data: any) => request<any>(`/reserve/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
  deleteReserve: (id: number) => request<any>(`/reserve/${id}`, { method: "DELETE" }),
  getReserveContributions: () => request<any[]>("/reserve/contributions"),
  createReserveContribution: (data: any) => request<any>("/reserve/contributions", { method: "POST", body: JSON.stringify(data) }),
  deleteReserveContribution: (id: number) => request<any>(`/reserve-contributions/${id}`, { method: "DELETE" }),
  getInvestments: () => request<any[]>("/investments"),
  createInvestment: (data: any) => request<any>("/investments", { method: "POST", body: JSON.stringify(data) }),
  updateInvestment: (id: number, data: any) => request<any>(`/investments/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
  deleteInvestment: (id: number) => request<any>(`/investments/${id}`, { method: "DELETE" }),
  getInvestmentContributions: (id: number) => request<any[]>(`/investments/${id}/contributions`),
  createInvestmentContribution: (id: number, data: any) => request<any>(`/investments/${id}/contributions`, { method: "POST", body: JSON.stringify(data) }),
  deleteInvestmentContribution: (id: number) => request<any>(`/investment-contributions/${id}`, { method: "DELETE" }),
};
