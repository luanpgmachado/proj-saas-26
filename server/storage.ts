import {
  categories,
  paymentMethods,
  transactions,
  recurrences,
  goals,
  goalContributions,
  reserves,
  reserveContributions,
  investments,
  investmentContributions,
  users,
  tokens,
  workspaces,
  workspaceMembers,
  auditLog,
  accessGroups,
  accessGroupPermissions,
  userAccessGroups,
  type Category,
  type InsertCategory,
  type PaymentMethod,
  type InsertPaymentMethod,
  type Transaction,
  type InsertTransaction,
  type Recurrence,
  type InsertRecurrence,
  type Goal,
  type InsertGoal,
  type GoalContribution,
  type InsertGoalContribution,
  type Reserve,
  type InsertReserve,
  type ReserveContribution,
  type InsertReserveContribution,
  type Investment,
  type InsertInvestment,
  type InvestmentContribution,
  type InsertInvestmentContribution,
  type User,
  type InsertUser,
  type Token,
  type InsertToken,
  type InsertAuditLogEntry,
  type Workspace,
} from "@shared/schema";
import { GRUPOS_INICIAIS, GRUPO_ADMINISTRADOR, GRUPO_MEMBRO, normalizarPermissoes } from "@shared/permissoes";
import { db, pool } from "./db";
import { eq, and, gte, gt, lt, lte, isNotNull, isNull, inArray, desc, ne, or, count, asc } from "drizzle-orm";

export class HttpError extends Error {
  statusCode: number;

  constructor(statusCode: number, message: string) {
    super(message);
    this.statusCode = statusCode;
  }
}

// Escritas financeiras recebem dados sem workspaceId: o workspace nunca vem do corpo
// da requisicao (docs/canonicos/MODELO_DADOS.md, Regras de multiusuario).
type SemWorkspace<T> = Omit<T, "workspaceId">;

function semWorkspaceId<T extends object>(data: T): Omit<T, "workspaceId"> {
  const { workspaceId: _ignorado, ...resto } = data as T & { workspaceId?: unknown };
  return resto;
}

const recurrenceTypes = new Set(["entry", "exit"]);
const recurrenceGroups = new Set(["fixed", "installment", "entry"]);
const recurrenceStatuses = new Set(["active", "paused"]);
const categoryKinds = new Set(["income", "expense"]);
const transactionTypes = new Set(["entry", "exit"]);

function normalizeRecurrenceText(value: string | undefined | null): string | undefined {
  if (value === undefined || value === null) return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function normalizeRecurrenceStatus(value: unknown): string | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "string") return undefined;
  if (value === "canceled") return "paused";
  return value;
}

function normalizeCategoryName(value: unknown): string | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function assertIntegerNonNegative(value: unknown, field: string) {
  if (value === undefined) return;
  if (value === null) return;
  if (!Number.isInteger(value) || (value as number) < 0) {
    throw new HttpError(400, `${field} inválido`);
  }
}

function isValidIsoDate(value: string | undefined | null): boolean {
  if (!value) return false;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime());
}

function parseYearMonth(value: string): { year: number; month: number } | null {
  if (!/^\d{4}-\d{2}$/.test(value)) return null;
  const [yearStr, monthStr] = value.split("-");
  const year = Number(yearStr);
  const month = Number(monthStr);
  if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12) return null;
  return { year, month };
}

function getLastDayOfMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function toIsoDate(year: number, month: number, day: number): string {
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function getTodayIsoLocal(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function getMonthIndex(year: number, month: number): number {
  return year * 12 + (month - 1);
}

function addMonths(year: number, month: number, delta: number): { year: number; month: number } {
  const index = getMonthIndex(year, month) + delta;
  const newYear = Math.floor(index / 12);
  const newMonth = (index % 12) + 1;
  return { year: newYear, month: newMonth };
}

function toYearMonth(year: number, month: number): string {
  return `${year}-${String(month).padStart(2, "0")}`;
}

function assertRecurrenceRules(data: {
  description?: string | null;
  type?: string | null;
  group?: string | null;
  amountCents?: number | null;
  startDate?: string | null;
  endDate?: string | null;
  dayOfMonth?: number | null;
  installmentTotal?: number | null;
  status?: string | null;
}) {
  const errors: string[] = [];

  if (!data.description) errors.push("description é obrigatório");
  if (!data.type || !recurrenceTypes.has(data.type)) errors.push("type inválido");
  if (!data.group || !recurrenceGroups.has(data.group)) errors.push("group inválido");
  if (!data.status || !recurrenceStatuses.has(data.status)) errors.push("status inválido");
  if (data.amountCents === undefined || data.amountCents === null || data.amountCents <= 0) {
    errors.push("amountCents deve ser maior que zero");
  }

  if (!data.startDate || !isValidIsoDate(data.startDate)) {
    errors.push("startDate inválido");
  }
  if (data.endDate && !isValidIsoDate(data.endDate)) {
    errors.push("endDate inválido");
  }
  if (data.startDate && data.endDate) {
    if (data.endDate < data.startDate) errors.push("endDate deve ser >= startDate");
  }

  if (data.dayOfMonth === undefined || data.dayOfMonth === null || !Number.isInteger(data.dayOfMonth)) {
    errors.push("dayOfMonth inválido");
  } else if (data.dayOfMonth < 1 || data.dayOfMonth > 31) {
    errors.push("dayOfMonth deve estar entre 1 e 31");
  }

  if (data.type === "entry" && data.group !== "entry") {
    errors.push("entry exige group = entry");
  }
  if (data.type === "exit" && data.group === "entry") {
    errors.push("exit não pode usar group = entry");
  }

  if (data.group === "installment") {
    if (!data.endDate) {
      errors.push("endDate é obrigatório para parcelamento");
    }
    if (data.installmentTotal === undefined || data.installmentTotal === null || data.installmentTotal < 1) {
      errors.push("installmentTotal é obrigatório para parcelamento");
    }
  } else if (data.installmentTotal !== undefined && data.installmentTotal !== null) {
    errors.push("installmentTotal só é permitido quando group = installment");
  }

  if (errors.length > 0) {
    throw new Error(errors.join("; "));
  }
}

// Escopo por workspace (DEV-437, v2.0.0): toda funcao financeira recebe `workspaceId`
// como primeiro argumento, vindo do vinculo do usuario autenticado (server/workspace.ts).
// Leitura, edicao e exclusao filtram por ele; registro de outro workspace e tratado como
// inexistente (rota responde 404). Referencia a categoria, metodo ou recorrencia de outro
// workspace responde 400.
export interface IStorage {
  getWorkspaceIdDoUsuario(userId: number): Promise<number | undefined>;
  getCategories(workspaceId: number): Promise<Category[]>;
  createCategory(workspaceId: number, category: SemWorkspace<InsertCategory>): Promise<Category>;
  updateCategory(workspaceId: number, id: number, category: Partial<InsertCategory>): Promise<Category | undefined>;
  deleteCategory(workspaceId: number, id: number): Promise<boolean>;
  getPaymentMethods(workspaceId: number): Promise<PaymentMethod[]>;
  createPaymentMethod(workspaceId: number, method: SemWorkspace<InsertPaymentMethod>): Promise<PaymentMethod>;
  updatePaymentMethod(workspaceId: number, id: number, method: Partial<InsertPaymentMethod>): Promise<PaymentMethod | undefined>;
  deletePaymentMethod(workspaceId: number, id: number): Promise<boolean>;
  getTransactions(workspaceId: number, filters: { month?: string; categoryId?: number; methodId?: number; type?: string; group?: string }): Promise<Transaction[]>;
  createTransaction(workspaceId: number, transaction: SemWorkspace<InsertTransaction>): Promise<Transaction>;
  updateTransaction(workspaceId: number, id: number, transaction: Partial<InsertTransaction>): Promise<Transaction | undefined>;
  deleteTransaction(workspaceId: number, id: number): Promise<boolean>;
  getRecurrences(workspaceId: number): Promise<Recurrence[]>;
  createRecurrence(workspaceId: number, recurrence: SemWorkspace<InsertRecurrence>): Promise<Recurrence>;
  updateRecurrence(workspaceId: number, id: number, recurrence: Partial<InsertRecurrence>): Promise<Recurrence | undefined>;
  deleteRecurrence(workspaceId: number, id: number): Promise<{ deletedUnpaidTransactions: number; detachedPaidTransactions: number } | undefined>;
  generateRecurrenceTransactions(workspaceId: number, month: string): Promise<Transaction[]>;
  getMonthSummary(workspaceId: number, month: string): Promise<{ entriesCents: number; exitsCents: number; paidExitsCents: number; balanceCents: number; realBalanceCents: number }>;
  getCategorySpend(workspaceId: number, month: string): Promise<{ categoryId: number; categoryName: string; budgetCents: number | null; spentCents: number; diffCents: number }[]>;
  getGoals(workspaceId: number): Promise<(Goal & { currentCents: number; progressPercent: number })[]>;
  createGoal(workspaceId: number, goal: SemWorkspace<InsertGoal>): Promise<Goal>;
  updateGoal(workspaceId: number, id: number, goal: Partial<InsertGoal>): Promise<Goal | undefined>;
  deleteGoal(workspaceId: number, id: number): Promise<boolean>;
  getGoalContributions(workspaceId: number, goalId: number): Promise<GoalContribution[] | undefined>;
  createGoalContribution(workspaceId: number, goalId: number, contribution: Omit<InsertGoalContribution, "goalId">): Promise<GoalContribution | undefined>;
  deleteGoalContribution(workspaceId: number, id: number): Promise<boolean>;
  getReserve(workspaceId: number): Promise<(Reserve & { currentCents: number }) | undefined>;
  createReserve(workspaceId: number, reserve: SemWorkspace<InsertReserve>): Promise<Reserve>;
  updateReserve(workspaceId: number, id: number, reserve: Partial<InsertReserve>): Promise<Reserve | undefined>;
  deleteReserve(workspaceId: number, id: number): Promise<boolean>;
  getReserveContributions(workspaceId: number): Promise<ReserveContribution[]>;
  createReserveContribution(workspaceId: number, reserveId: number, contribution: Omit<InsertReserveContribution, "reserveId">): Promise<ReserveContribution | undefined>;
  deleteReserveContribution(workspaceId: number, id: number): Promise<boolean>;
  getInvestments(workspaceId: number): Promise<(Investment & { currentCents: number })[]>;
  createInvestment(workspaceId: number, investment: SemWorkspace<InsertInvestment>): Promise<Investment>;
  updateInvestment(workspaceId: number, id: number, investment: Partial<InsertInvestment>): Promise<Investment | undefined>;
  deleteInvestment(workspaceId: number, id: number): Promise<boolean>;
  getInvestmentContributions(workspaceId: number, investmentId: number): Promise<InvestmentContribution[] | undefined>;
  createInvestmentContribution(workspaceId: number, investmentId: number, contribution: Omit<InsertInvestmentContribution, "investmentId">): Promise<InvestmentContribution | undefined>;
  deleteInvestmentContribution(workspaceId: number, id: number): Promise<boolean>;
  getAnnualSummary(workspaceId: number, year: string): Promise<{ month: string; entriesCents: number; exitsCents: number; balanceCents: number }[]>;
}

export class DatabaseStorage implements IStorage {
  // Workspace do usuario pelo vinculo (na v2.0.0 cada usuario tem exatamente um).
  async getWorkspaceIdDoUsuario(userId: number): Promise<number | undefined> {
    const [vinculo] = await db
      .select({ workspaceId: workspaceMembers.workspaceId })
      .from(workspaceMembers)
      .where(eq(workspaceMembers.userId, userId))
      .limit(1);
    return vinculo?.workspaceId;
  }

  async getWorkspace(id: number): Promise<Workspace | undefined> {
    const [found] = await db.select().from(workspaces).where(eq(workspaces.id, id));
    return found;
  }

  // Referencias cruzadas ficam no mesmo workspace (MODELO_DADOS, Regras de multiusuario).
  // So confere os campos presentes e nao nulos; id de outro workspace ou inexistente = 400.
  private async assertReferenciasDoWorkspace(
    workspaceId: number,
    refs: { categoryId?: number | null; paymentMethodId?: number | null; recurrenceId?: number | null },
  ): Promise<void> {
    if (refs.categoryId !== undefined && refs.categoryId !== null) {
      const [found] = await db
        .select({ id: categories.id })
        .from(categories)
        .where(and(eq(categories.id, refs.categoryId), eq(categories.workspaceId, workspaceId)));
      if (!found) throw new HttpError(400, "categoryId inválido");
    }
    if (refs.paymentMethodId !== undefined && refs.paymentMethodId !== null) {
      const [found] = await db
        .select({ id: paymentMethods.id })
        .from(paymentMethods)
        .where(and(eq(paymentMethods.id, refs.paymentMethodId), eq(paymentMethods.workspaceId, workspaceId)));
      if (!found) throw new HttpError(400, "paymentMethodId inválido");
    }
    if (refs.recurrenceId !== undefined && refs.recurrenceId !== null) {
      const [found] = await db
        .select({ id: recurrences.id })
        .from(recurrences)
        .where(and(eq(recurrences.id, refs.recurrenceId), eq(recurrences.workspaceId, workspaceId)));
      if (!found) throw new HttpError(400, "recurrenceId inválido");
    }
  }

  private async generateRecurrenceTransactionsForMonth(workspaceId: number, month: string, recurrenceId?: number): Promise<Transaction[]> {
    const parsed = parseYearMonth(month);
    if (!parsed) {
      throw new Error("month inválido. Use YYYY-MM.");
    }
    const { year, month: monthNum } = parsed;
    const lastDay = getLastDayOfMonth(year, monthNum);
    const monthStart = toIsoDate(year, monthNum, 1);
    const monthEnd = toIsoDate(year, monthNum, lastDay);

    const activeConditions = [eq(recurrences.workspaceId, workspaceId), eq(recurrences.status, "active")];
    if (recurrenceId !== undefined) {
      activeConditions.push(eq(recurrences.id, recurrenceId));
    }

    const activeRecurrences = await db
      .select()
      .from(recurrences)
      .where(and(...activeConditions));

    const existingConditions = [
      eq(transactions.workspaceId, workspaceId),
      gte(transactions.date, monthStart),
      lte(transactions.date, monthEnd),
      isNotNull(transactions.recurrenceId),
    ];

    if (recurrenceId !== undefined) {
      existingConditions.push(eq(transactions.recurrenceId, recurrenceId));
    }

    const existing = await db
      .select()
      .from(transactions)
      .where(and(...existingConditions));

    const existingKeys = new Set(
      existing.map((t) => `${t.recurrenceId}-${t.date}`),
    );

    const toInsert: InsertTransaction[] = [];

    for (const recurrence of activeRecurrences) {
      if (!recurrence.startDate) continue;

      const [startYear, startMonth, startDay] = recurrence.startDate.split("-").map(Number);
      if (!startYear || !startMonth || !startDay) continue;

      const startMonthLastDay = getLastDayOfMonth(startYear, startMonth);
      const startOccurrenceDay = Math.min(recurrence.dayOfMonth, startMonthLastDay);
      const startOccurrenceDate = toIsoDate(startYear, startMonth, startOccurrenceDay);

      const firstOccurrenceMonth = startOccurrenceDate < recurrence.startDate
        ? addMonths(startYear, startMonth, 1)
        : { year: startYear, month: startMonth };

      const firstIndex = getMonthIndex(firstOccurrenceMonth.year, firstOccurrenceMonth.month);
      const targetIndex = getMonthIndex(year, monthNum);
      const monthDiff = targetIndex - firstIndex;

      if (monthDiff < 0) continue;

      const occurrenceDay = Math.min(recurrence.dayOfMonth, lastDay);
      const occurrenceDate = toIsoDate(year, monthNum, occurrenceDay);

      if (occurrenceDate < recurrence.startDate) continue;
      if (recurrence.endDate && occurrenceDate > recurrence.endDate) continue;

      let installmentIndex: number | undefined;
      if (recurrence.group === "installment") {
        installmentIndex = monthDiff + 1;
        if (recurrence.installmentTotal && installmentIndex > recurrence.installmentTotal) {
          continue;
        }
      }

      const key = `${recurrence.id}-${occurrenceDate}`;
      if (existingKeys.has(key)) continue;

      toInsert.push({
        workspaceId: recurrence.workspaceId,
        date: occurrenceDate,
        description: recurrence.description,
        type: recurrence.type,
        amountCents: recurrence.amountCents,
        categoryId: recurrence.categoryId,
        paymentMethodId: recurrence.paymentMethodId,
        group: recurrence.group,
        recurrenceId: recurrence.id,
        installmentGroupId: recurrence.group === "installment" ? `recurrence-${recurrence.id}` : null,
        installmentIndex,
        installmentTotal: recurrence.group === "installment" ? recurrence.installmentTotal ?? null : null,
      });
    }

    if (toInsert.length === 0) return [];
    const created = await db.insert(transactions).values(toInsert).returning();
    return created;
  }

  private getAutoGenerationMonths(recurrence: Recurrence): string[] {
    const start = parseYearMonth(recurrence.startDate.slice(0, 7));
    if (!start) return [];

    let end: { year: number; month: number } | null = null;

    if (recurrence.group === "fixed") {
      if (recurrence.endDate) {
        end = parseYearMonth(recurrence.endDate.slice(0, 7));
      } else {
        end = addMonths(start.year, start.month, 23);
      }
    } else if (recurrence.group === "installment") {
      if (!recurrence.endDate) return [];
      end = parseYearMonth(recurrence.endDate.slice(0, 7));
    } else {
      return [];
    }

    if (!end) return [];

    const startIndex = getMonthIndex(start.year, start.month);
    const endIndex = getMonthIndex(end.year, end.month);
    if (endIndex < startIndex) return [];

    const months: string[] = [];
    for (let index = startIndex; index <= endIndex; index++) {
      const year = Math.floor(index / 12);
      const month = (index % 12) + 1;
      months.push(toYearMonth(year, month));
    }
    return months;
  }

  private async executarGeracaoAutomaticaRecorrencia(recurrence: Recurrence): Promise<void> {
    const monthsToGenerate = this.getAutoGenerationMonths(recurrence);
    for (const month of monthsToGenerate) {
      await this.generateRecurrenceTransactionsForMonth(recurrence.workspaceId, month, recurrence.id);
    }
  }

  async getCategories(workspaceId: number): Promise<Category[]> {
    return db.select().from(categories).where(eq(categories.workspaceId, workspaceId));
  }

  async createCategory(workspaceId: number, category: SemWorkspace<InsertCategory>): Promise<Category> {
    const name = normalizeCategoryName((category as any).name);
    if (!name) throw new HttpError(400, "name é obrigatório");

    const kind = (category as any).kind;
    if (typeof kind !== "string" || !categoryKinds.has(kind)) {
      throw new HttpError(400, "kind inválido");
    }

    assertIntegerNonNegative((category as any).monthlyBudgetCents, "monthlyBudgetCents");

    const normalized: InsertCategory = {
      ...semWorkspaceId(category),
      name,
      kind,
      workspaceId,
    };

    const [created] = await db.insert(categories).values(normalized).returning();
    return created;
  }

  async updateCategory(workspaceId: number, id: number, category: Partial<InsertCategory>): Promise<Category | undefined> {
    const doWorkspace = and(eq(categories.id, id), eq(categories.workspaceId, workspaceId));
    const [existing] = await db.select().from(categories).where(doWorkspace);
    if (!existing) return undefined;

    const patch: Partial<InsertCategory> = {};

    if (Object.prototype.hasOwnProperty.call(category, "name")) {
      const name = normalizeCategoryName((category as any).name);
      if (!name) throw new HttpError(400, "name inválido");
      patch.name = name;
    }

    if (Object.prototype.hasOwnProperty.call(category, "kind")) {
      const kind = (category as any).kind;
      if (typeof kind !== "string" || !categoryKinds.has(kind)) {
        throw new HttpError(400, "kind inválido");
      }
      patch.kind = kind;
    }

    if (Object.prototype.hasOwnProperty.call(category, "monthlyBudgetCents")) {
      const budget = (category as any).monthlyBudgetCents;
      assertIntegerNonNegative(budget, "monthlyBudgetCents");
      patch.monthlyBudgetCents = budget as any;
    }

    const [updated] = await db.update(categories).set(patch).where(doWorkspace).returning();
    return updated;
  }

  async deleteCategory(workspaceId: number, id: number): Promise<boolean> {
    const doWorkspace = and(eq(categories.id, id), eq(categories.workspaceId, workspaceId));
    const [existing] = await db.select({ id: categories.id }).from(categories).where(doWorkspace);
    if (!existing) return false;

    const [txn] = await db
      .select({ id: transactions.id })
      .from(transactions)
      .where(and(eq(transactions.workspaceId, workspaceId), eq(transactions.categoryId, id)))
      .limit(1);
    if (txn) {
      throw new HttpError(409, "Categoria em uso por lançamentos. Remova/edite os lançamentos antes de excluir.");
    }

    const [rec] = await db
      .select({ id: recurrences.id })
      .from(recurrences)
      .where(and(eq(recurrences.workspaceId, workspaceId), eq(recurrences.categoryId, id)))
      .limit(1);
    if (rec) {
      throw new HttpError(409, "Categoria em uso por recorrências. Remova/edite as recorrências antes de excluir.");
    }

    const result = await db.delete(categories).where(doWorkspace).returning();
    return result.length > 0;
  }

  async getPaymentMethods(workspaceId: number): Promise<PaymentMethod[]> {
    return db.select().from(paymentMethods).where(eq(paymentMethods.workspaceId, workspaceId));
  }

  async createPaymentMethod(workspaceId: number, method: SemWorkspace<InsertPaymentMethod>): Promise<PaymentMethod> {
    const [created] = await db.insert(paymentMethods).values({ ...semWorkspaceId(method), workspaceId }).returning();
    return created;
  }

  async updatePaymentMethod(workspaceId: number, id: number, method: Partial<InsertPaymentMethod>): Promise<PaymentMethod | undefined> {
    const [updated] = await db
      .update(paymentMethods)
      .set(semWorkspaceId(method))
      .where(and(eq(paymentMethods.id, id), eq(paymentMethods.workspaceId, workspaceId)))
      .returning();
    return updated;
  }

  async deletePaymentMethod(workspaceId: number, id: number): Promise<boolean> {
    const result = await db
      .delete(paymentMethods)
      .where(and(eq(paymentMethods.id, id), eq(paymentMethods.workspaceId, workspaceId)))
      .returning();
    return result.length > 0;
  }

  async getTransactions(workspaceId: number, filters: { month?: string; categoryId?: number; methodId?: number; type?: string; group?: string }): Promise<Transaction[]> {
    const conditions = [eq(transactions.workspaceId, workspaceId)];

    if (filters.month) {
      const [year, monthNum] = filters.month.split("-").map(Number);
      const startDate = `${year}-${String(monthNum).padStart(2, "0")}-01`;
      const lastDay = new Date(year, monthNum, 0).getDate();
      const endDate = `${year}-${String(monthNum).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`;
      conditions.push(gte(transactions.date, startDate));
      conditions.push(lte(transactions.date, endDate));
    }
    if (filters.categoryId) {
      conditions.push(eq(transactions.categoryId, filters.categoryId));
    }
    if (filters.methodId) {
      conditions.push(eq(transactions.paymentMethodId, filters.methodId));
    }
    if (filters.type) {
      conditions.push(eq(transactions.type, filters.type));
    }
    if (filters.group) {
      conditions.push(eq(transactions.group, filters.group));
    }

    return db.select().from(transactions).where(and(...conditions));
  }

  async createTransaction(workspaceId: number, transaction: SemWorkspace<InsertTransaction>): Promise<Transaction> {
    const normalized: InsertTransaction = {
      ...semWorkspaceId(transaction),
      workspaceId,
    };

    const tipoFinal = normalized.type as any as string;
    if (!transactionTypes.has(tipoFinal)) {
      throw new HttpError(400, "type inválido");
    }

    await this.assertReferenciasDoWorkspace(workspaceId, normalized);

    const isPaidFinal = normalized.isPaid ?? false;
    const paidAtFinal = normalized.paidAt ?? null;

    if (tipoFinal === "entry") {
      if (isPaidFinal) {
        throw new HttpError(400, "Não é possível marcar lançamento do tipo entry como pago.");
      }
      normalized.isPaid = false;
      normalized.paidAt = null;
    } else {
      if (isPaidFinal) {
        if (paidAtFinal && !isValidIsoDate(paidAtFinal)) {
          throw new HttpError(400, "paidAt inválido. Use YYYY-MM-DD.");
        }
        normalized.isPaid = true;
        normalized.paidAt = paidAtFinal ?? getTodayIsoLocal();
      } else {
        normalized.isPaid = false;
        normalized.paidAt = null;
      }
    }

    const [created] = await db.insert(transactions).values(normalized).returning();
    return created;
  }

  async updateTransaction(workspaceId: number, id: number, transaction: Partial<InsertTransaction>): Promise<Transaction | undefined> {
    const doWorkspace = and(eq(transactions.id, id), eq(transactions.workspaceId, workspaceId));
    const [existing] = await db.select().from(transactions).where(doWorkspace);
    if (!existing) return undefined;

    const normalizedPatch: Partial<InsertTransaction> = { ...semWorkspaceId(transaction) };

    const tipoFinal = (normalizedPatch.type ?? existing.type) as any as string;
    if (!transactionTypes.has(tipoFinal)) {
      throw new HttpError(400, "type inválido");
    }

    await this.assertReferenciasDoWorkspace(workspaceId, normalizedPatch);

    const isPaidFinal = (normalizedPatch.isPaid ?? existing.isPaid) as boolean;
    const paidAtFinal = (normalizedPatch.paidAt ?? existing.paidAt) as string | null;

    if (normalizedPatch.isPaid === true && tipoFinal !== "exit") {
      throw new HttpError(400, "Apenas lançamentos do tipo exit podem ser marcados como pagos.");
    }

    if (tipoFinal === "entry") {
      normalizedPatch.isPaid = false;
      normalizedPatch.paidAt = null;
    } else {
      if (isPaidFinal) {
        if (paidAtFinal && !isValidIsoDate(paidAtFinal)) {
          throw new HttpError(400, "paidAt inválido. Use YYYY-MM-DD.");
        }
        normalizedPatch.isPaid = true;
        if (!paidAtFinal) {
          normalizedPatch.paidAt = getTodayIsoLocal();
        }
      } else {
        normalizedPatch.isPaid = false;
        normalizedPatch.paidAt = null;
      }
    }

    const [updated] = await db.update(transactions).set(normalizedPatch).where(doWorkspace).returning();
    return updated;
  }

  async deleteTransaction(workspaceId: number, id: number): Promise<boolean> {
    const result = await db
      .delete(transactions)
      .where(and(eq(transactions.id, id), eq(transactions.workspaceId, workspaceId)))
      .returning();
    return result.length > 0;
  }

  async getRecurrences(workspaceId: number): Promise<Recurrence[]> {
    const result = await db.select().from(recurrences).where(eq(recurrences.workspaceId, workspaceId));
    return result.map((r) => ({
      ...r,
      status: r.status === "canceled" ? "paused" : r.status,
    }));
  }

  async createRecurrence(workspaceId: number, recurrence: SemWorkspace<InsertRecurrence>): Promise<Recurrence> {
    const normalized = {
      ...semWorkspaceId(recurrence),
      workspaceId,
      description: normalizeRecurrenceText(recurrence.description) ?? "",
      status: normalizeRecurrenceStatus((recurrence as any).status) ?? (recurrence as any).status,
    };
    assertRecurrenceRules(normalized);
    await this.assertReferenciasDoWorkspace(workspaceId, normalized);
    const [created] = await db.insert(recurrences).values(normalized).returning();
    await this.executarGeracaoAutomaticaRecorrencia(created);

    return created;
  }

  async updateRecurrence(workspaceId: number, id: number, recurrence: Partial<InsertRecurrence>): Promise<Recurrence | undefined> {
    const doWorkspace = and(eq(recurrences.id, id), eq(recurrences.workspaceId, workspaceId));
    const [existing] = await db.select().from(recurrences).where(doWorkspace);
    if (!existing) return undefined;

    const normalizedPatch: Partial<InsertRecurrence> = { ...semWorkspaceId(recurrence) };
    if (recurrence.description !== undefined) {
      normalizedPatch.description = normalizeRecurrenceText(recurrence.description) ?? "";
    }
    if (recurrence.status !== undefined) {
      normalizedPatch.status = normalizeRecurrenceStatus(recurrence.status) as any;
    }
    if (existing.status === "canceled" && normalizedPatch.status === undefined) {
      normalizedPatch.status = "paused";
    }

    const merged = { ...existing, ...normalizedPatch };
    assertRecurrenceRules(merged);
    await this.assertReferenciasDoWorkspace(workspaceId, normalizedPatch);

    const [updated] = await db.update(recurrences).set(normalizedPatch).where(doWorkspace).returning();
    if (updated) {
      await this.executarGeracaoAutomaticaRecorrencia(updated);
    }
    return updated;
  }

  async deleteRecurrence(workspaceId: number, id: number): Promise<{ deletedUnpaidTransactions: number; detachedPaidTransactions: number } | undefined> {
    return db.transaction(async (tx) => {
      const doWorkspace = and(eq(recurrences.id, id), eq(recurrences.workspaceId, workspaceId));
      const [existing] = await tx.select({ id: recurrences.id }).from(recurrences).where(doWorkspace);
      if (!existing) return undefined;

      const detached = await tx
        .update(transactions)
        .set({ recurrenceId: null })
        .where(and(eq(transactions.workspaceId, workspaceId), eq(transactions.recurrenceId, id), eq(transactions.isPaid, true)))
        .returning({ id: transactions.id });

      const deleted = await tx
        .delete(transactions)
        .where(and(eq(transactions.workspaceId, workspaceId), eq(transactions.recurrenceId, id), eq(transactions.isPaid, false)))
        .returning({ id: transactions.id });

      await tx.delete(recurrences).where(doWorkspace);

      return { deletedUnpaidTransactions: deleted.length, detachedPaidTransactions: detached.length };
    });
  }

  async generateRecurrenceTransactions(workspaceId: number, month: string): Promise<Transaction[]> {
    return this.generateRecurrenceTransactionsForMonth(workspaceId, month);
  }

  async getMonthSummary(workspaceId: number, month: string): Promise<{ entriesCents: number; exitsCents: number; paidExitsCents: number; balanceCents: number; realBalanceCents: number }> {
    const txns = await this.getTransactions(workspaceId, { month });
    const entriesCents = txns.filter((t) => t.type === "entry").reduce((acc, t) => acc + t.amountCents, 0);
    const exitsCents = txns.filter((t) => t.type === "exit").reduce((acc, t) => acc + t.amountCents, 0);
    const paidExitsCents = txns
      .filter((t) => t.type === "exit" && t.isPaid)
      .reduce((acc, t) => acc + t.amountCents, 0);
    const balanceCents = entriesCents - exitsCents;
    const realBalanceCents = entriesCents - paidExitsCents;
    return { entriesCents, exitsCents, paidExitsCents, balanceCents, realBalanceCents };
  }

  async getCategorySpend(workspaceId: number, month: string): Promise<{ categoryId: number; categoryName: string; budgetCents: number | null; spentCents: number; diffCents: number }[]> {
    const cats = await this.getCategories(workspaceId);
    const txns = await this.getTransactions(workspaceId, { month, type: "exit" });

    return cats
      .filter((c) => c.kind === "expense")
      .map((cat) => {
        const spentCents = txns.filter((t) => t.categoryId === cat.id).reduce((acc, t) => acc + t.amountCents, 0);
        const diffCents = cat.monthlyBudgetCents ? cat.monthlyBudgetCents - spentCents : -spentCents;
        return {
          categoryId: cat.id,
          categoryName: cat.name,
          budgetCents: cat.monthlyBudgetCents,
          spentCents,
          diffCents,
        };
      });
  }

  private async getGoalDoWorkspace(workspaceId: number, goalId: number): Promise<Goal | undefined> {
    const [goal] = await db.select().from(goals).where(and(eq(goals.id, goalId), eq(goals.workspaceId, workspaceId)));
    return goal;
  }

  async getGoals(workspaceId: number): Promise<(Goal & { currentCents: number; progressPercent: number })[]> {
    const allGoals = await db.select().from(goals).where(eq(goals.workspaceId, workspaceId));
    const result = [];
    for (const goal of allGoals) {
      const contributions = await db.select().from(goalContributions).where(eq(goalContributions.goalId, goal.id));
      const currentCents = contributions.reduce((acc, c) => acc + c.amountCents, 0);
      const progressPercent = goal.targetCents > 0 ? Math.round((currentCents / goal.targetCents) * 100) : 0;
      result.push({ ...goal, currentCents, progressPercent });
    }
    return result;
  }

  async createGoal(workspaceId: number, goal: SemWorkspace<InsertGoal>): Promise<Goal> {
    const [created] = await db.insert(goals).values({ ...semWorkspaceId(goal), workspaceId }).returning();
    return created;
  }

  async updateGoal(workspaceId: number, id: number, goal: Partial<InsertGoal>): Promise<Goal | undefined> {
    const [updated] = await db
      .update(goals)
      .set(semWorkspaceId(goal))
      .where(and(eq(goals.id, id), eq(goals.workspaceId, workspaceId)))
      .returning();
    return updated;
  }

  async deleteGoal(workspaceId: number, id: number): Promise<boolean> {
    if (!(await this.getGoalDoWorkspace(workspaceId, id))) return false;
    await db.delete(goalContributions).where(eq(goalContributions.goalId, id));
    const result = await db.delete(goals).where(and(eq(goals.id, id), eq(goals.workspaceId, workspaceId))).returning();
    return result.length > 0;
  }

  // undefined = meta inexistente ou de outro workspace (rota responde 404).
  async getGoalContributions(workspaceId: number, goalId: number): Promise<GoalContribution[] | undefined> {
    if (!(await this.getGoalDoWorkspace(workspaceId, goalId))) return undefined;
    return db.select().from(goalContributions).where(eq(goalContributions.goalId, goalId));
  }

  async createGoalContribution(workspaceId: number, goalId: number, contribution: Omit<InsertGoalContribution, "goalId">): Promise<GoalContribution | undefined> {
    if (!(await this.getGoalDoWorkspace(workspaceId, goalId))) return undefined;
    const [created] = await db.insert(goalContributions).values({ ...contribution, goalId }).returning();
    return created;
  }

  async deleteGoalContribution(workspaceId: number, id: number): Promise<boolean> {
    const metasDoWorkspace = db.select({ id: goals.id }).from(goals).where(eq(goals.workspaceId, workspaceId));
    const result = await db
      .delete(goalContributions)
      .where(and(eq(goalContributions.id, id), inArray(goalContributions.goalId, metasDoWorkspace)))
      .returning();
    return result.length > 0;
  }

  async getReserve(workspaceId: number): Promise<(Reserve & { currentCents: number }) | undefined> {
    const [reserve] = await db.select().from(reserves).where(eq(reserves.workspaceId, workspaceId)).orderBy(reserves.id).limit(1);
    if (!reserve) return undefined;
    const contributions = await db.select().from(reserveContributions).where(eq(reserveContributions.reserveId, reserve.id));
    const currentCents = contributions.reduce((acc, c) => acc + c.amountCents, 0);
    return { ...reserve, currentCents };
  }

  async createReserve(workspaceId: number, reserve: SemWorkspace<InsertReserve>): Promise<Reserve> {
    const [created] = await db.insert(reserves).values({ ...semWorkspaceId(reserve), workspaceId }).returning();
    return created;
  }

  async updateReserve(workspaceId: number, id: number, reserve: Partial<InsertReserve>): Promise<Reserve | undefined> {
    const [updated] = await db
      .update(reserves)
      .set(semWorkspaceId(reserve))
      .where(and(eq(reserves.id, id), eq(reserves.workspaceId, workspaceId)))
      .returning();
    return updated;
  }

  async deleteReserve(workspaceId: number, id: number): Promise<boolean> {
    const doWorkspace = and(eq(reserves.id, id), eq(reserves.workspaceId, workspaceId));
    const [existing] = await db.select({ id: reserves.id }).from(reserves).where(doWorkspace);
    if (!existing) return false;
    await db.delete(reserveContributions).where(eq(reserveContributions.reserveId, id));
    const result = await db.delete(reserves).where(doWorkspace).returning();
    return result.length > 0;
  }

  async getReserveContributions(workspaceId: number): Promise<ReserveContribution[]> {
    const reserve = await this.getReserve(workspaceId);
    if (!reserve) return [];
    return db.select().from(reserveContributions).where(eq(reserveContributions.reserveId, reserve.id));
  }

  // undefined = reserva inexistente ou de outro workspace.
  async createReserveContribution(workspaceId: number, reserveId: number, contribution: Omit<InsertReserveContribution, "reserveId">): Promise<ReserveContribution | undefined> {
    const [reserve] = await db
      .select({ id: reserves.id })
      .from(reserves)
      .where(and(eq(reserves.id, reserveId), eq(reserves.workspaceId, workspaceId)));
    if (!reserve) return undefined;
    const [created] = await db.insert(reserveContributions).values({ ...contribution, reserveId }).returning();
    return created;
  }

  async deleteReserveContribution(workspaceId: number, id: number): Promise<boolean> {
    const reservasDoWorkspace = db.select({ id: reserves.id }).from(reserves).where(eq(reserves.workspaceId, workspaceId));
    const result = await db
      .delete(reserveContributions)
      .where(and(eq(reserveContributions.id, id), inArray(reserveContributions.reserveId, reservasDoWorkspace)))
      .returning();
    return result.length > 0;
  }

  private async getInvestmentDoWorkspace(workspaceId: number, investmentId: number): Promise<Investment | undefined> {
    const [investment] = await db
      .select()
      .from(investments)
      .where(and(eq(investments.id, investmentId), eq(investments.workspaceId, workspaceId)));
    return investment;
  }

  async getInvestments(workspaceId: number): Promise<(Investment & { currentCents: number })[]> {
    const allInvestments = await db.select().from(investments).where(eq(investments.workspaceId, workspaceId));
    const result = [];
    for (const inv of allInvestments) {
      const contributions = await db.select().from(investmentContributions).where(eq(investmentContributions.investmentId, inv.id));
      const currentCents = contributions.reduce((acc, c) => acc + c.amountCents, 0);
      result.push({ ...inv, currentCents });
    }
    return result;
  }

  async createInvestment(workspaceId: number, investment: SemWorkspace<InsertInvestment>): Promise<Investment> {
    const [created] = await db.insert(investments).values({ ...semWorkspaceId(investment), workspaceId }).returning();
    return created;
  }

  async updateInvestment(workspaceId: number, id: number, investment: Partial<InsertInvestment>): Promise<Investment | undefined> {
    const [updated] = await db
      .update(investments)
      .set(semWorkspaceId(investment))
      .where(and(eq(investments.id, id), eq(investments.workspaceId, workspaceId)))
      .returning();
    return updated;
  }

  async deleteInvestment(workspaceId: number, id: number): Promise<boolean> {
    if (!(await this.getInvestmentDoWorkspace(workspaceId, id))) return false;
    await db.delete(investmentContributions).where(eq(investmentContributions.investmentId, id));
    const result = await db
      .delete(investments)
      .where(and(eq(investments.id, id), eq(investments.workspaceId, workspaceId)))
      .returning();
    return result.length > 0;
  }

  // undefined = investimento inexistente ou de outro workspace (rota responde 404).
  async getInvestmentContributions(workspaceId: number, investmentId: number): Promise<InvestmentContribution[] | undefined> {
    if (!(await this.getInvestmentDoWorkspace(workspaceId, investmentId))) return undefined;
    return db.select().from(investmentContributions).where(eq(investmentContributions.investmentId, investmentId));
  }

  async createInvestmentContribution(workspaceId: number, investmentId: number, contribution: Omit<InsertInvestmentContribution, "investmentId">): Promise<InvestmentContribution | undefined> {
    if (!(await this.getInvestmentDoWorkspace(workspaceId, investmentId))) return undefined;
    const [created] = await db.insert(investmentContributions).values({ ...contribution, investmentId }).returning();
    return created;
  }

  async deleteInvestmentContribution(workspaceId: number, id: number): Promise<boolean> {
    const investimentosDoWorkspace = db.select({ id: investments.id }).from(investments).where(eq(investments.workspaceId, workspaceId));
    const result = await db
      .delete(investmentContributions)
      .where(and(eq(investmentContributions.id, id), inArray(investmentContributions.investmentId, investimentosDoWorkspace)))
      .returning();
    return result.length > 0;
  }

  async getAnnualSummary(workspaceId: number, year: string): Promise<{ month: string; entriesCents: number; exitsCents: number; balanceCents: number }[]> {
    const result = [];
    for (let m = 1; m <= 12; m++) {
      const month = `${year}-${m.toString().padStart(2, "0")}`;
      const { entriesCents, exitsCents, balanceCents } = await this.getMonthSummary(workspaceId, month);
      result.push({ month, entriesCents, exitsCents, balanceCents });
    }
    return result;
  }

  async getUserByEmail(email: string): Promise<User | undefined> {
    const [user] = await db.select().from(users).where(eq(users.email, email));
    return user;
  }

  async getUserById(id: number): Promise<User | undefined> {
    const [user] = await db.select().from(users).where(eq(users.id, id));
    return user;
  }

  // Usuario novo entra num workspace existente, com o papel de posse e os grupos
  // dados (DEV-443: vem do convite). Tudo numa transacao.
  async criarUsuarioNoWorkspace(
    user: InsertUser,
    workspaceId: number,
    role: "owner" | "member",
    groupIds: number[],
  ): Promise<User> {
    return db.transaction(async (tx) => {
      const [created] = await tx.insert(users).values(user).returning();
      await tx.insert(workspaceMembers).values({ workspaceId, userId: created.id, role });
      if (groupIds.length > 0) {
        await tx.insert(userAccessGroups).values(groupIds.map((groupId) => ({ userId: created.id, groupId })));
      }
      return created;
    });
  }

  // Convite para workspace novo (so admin da plataforma): cria o workspace com os grupos
  // iniciais e o usuario como owner no grupo Administrador.
  async criarUsuarioComWorkspaceNovo(user: InsertUser, workspaceName: string): Promise<{ user: User; workspace: Workspace }> {
    return db.transaction(async (tx) => {
      const [workspace] = await tx.insert(workspaces).values({ name: workspaceName }).returning();
      const grupos = await criarGruposIniciais(tx, workspace.id);
      const [created] = await tx.insert(users).values(user).returning();
      await tx.insert(workspaceMembers).values({ workspaceId: workspace.id, userId: created.id, role: "owner" });
      await tx.insert(userAccessGroups).values({ userId: created.id, groupId: grupos[GRUPO_ADMINISTRADOR] });
      return { user: created, workspace };
    });
  }

  // Script de linha de comando (server/scripts/create-user.ts): so funciona com um unico
  // workspace no banco; o usuario entra como membro no grupo Membro.
  async createUser(user: InsertUser): Promise<User> {
    const existentes = await db.select({ id: workspaces.id }).from(workspaces).orderBy(workspaces.id).limit(2);
    if (existentes.length !== 1) {
      throw new HttpError(500, "O script de criar usuário exige exatamente um workspace. Use o convite da seção Acessos.");
    }
    const workspaceId = existentes[0].id;
    const grupos = await db.transaction((tx) => criarGruposIniciais(tx, workspaceId));
    return this.criarUsuarioNoWorkspace(user, workspaceId, "member", [grupos[GRUPO_MEMBRO]]);
  }

  async createToken(token: InsertToken): Promise<Token> {
    const [created] = await db.insert(tokens).values(token).returning();
    return created;
  }

  async getTokenByHash(tokenHash: string, type: string): Promise<Token | undefined> {
    const [found] = await db
      .select()
      .from(tokens)
      .where(and(eq(tokens.tokenHash, tokenHash), eq(tokens.type, type)));
    return found;
  }

  async markTokenUsed(id: number): Promise<void> {
    await db.update(tokens).set({ usedAt: new Date() }).where(eq(tokens.id, id));
  }

  async markInviteTokensUsedForEmail(email: string): Promise<void> {
    await db
      .update(tokens)
      .set({ usedAt: new Date() })
      .where(and(eq(tokens.email, email), eq(tokens.type, "invite"), isNull(tokens.usedAt)));
  }

  async markResetTokensUsedForUser(userId: number): Promise<void> {
    await db
      .update(tokens)
      .set({ usedAt: new Date() })
      .where(and(eq(tokens.userId, userId), eq(tokens.type, "reset"), isNull(tokens.usedAt)));
  }

  async getUsers(): Promise<User[]> {
    return db.select().from(users);
  }

  async updateUser(id: number, patch: { name?: string; email?: string; isAdmin?: boolean }): Promise<User | undefined> {
    const [updated] = await db.update(users).set(patch).where(eq(users.id, id)).returning();
    return updated;
  }

  async updateUserPassword(id: number, passwordHash: string): Promise<void> {
    await db.update(users).set({ passwordHash }).where(eq(users.id, id));
  }

  async deleteUser(id: number): Promise<boolean> {
    const result = await db.delete(users).where(eq(users.id, id)).returning();
    return result.length > 0;
  }

  async deleteSessionsForUser(userId: number): Promise<void> {
    await pool.query(`DELETE FROM session WHERE (sess->>'userId')::int = $1`, [userId]);
  }

  // ---- Governanca de acessos (DEV-445) ----

  async setUserStatus(id: number, status: "active" | "blocked"): Promise<User | undefined> {
    const [updated] = await db.update(users).set({ status }).where(eq(users.id, id)).returning();
    return updated;
  }

  async registrarLogin(id: number): Promise<void> {
    await db.update(users).set({ lastLoginAt: new Date() }).where(eq(users.id, id));
  }

  // Membros do workspace com o papel de posse (owner | member). Usuario de outro
  // workspace nao aparece: as rotas de Acessos tratam como inexistente (404).
  async getMembrosDoWorkspace(workspaceId: number): Promise<MembroDoWorkspace[]> {
    const linhas = await db
      .select({ user: users, role: workspaceMembers.role })
      .from(workspaceMembers)
      .innerJoin(users, eq(users.id, workspaceMembers.userId))
      .where(eq(workspaceMembers.workspaceId, workspaceId))
      .orderBy(users.id);
    return linhas.map((l) => ({ ...l.user, role: l.role }));
  }

  async getMembroDoWorkspace(workspaceId: number, userId: number): Promise<MembroDoWorkspace | undefined> {
    const [linha] = await db
      .select({ user: users, role: workspaceMembers.role })
      .from(workspaceMembers)
      .innerJoin(users, eq(users.id, workspaceMembers.userId))
      .where(and(eq(workspaceMembers.workspaceId, workspaceId), eq(workspaceMembers.userId, userId)));
    return linha ? { ...linha.user, role: linha.role } : undefined;
  }

  async setRoleNoWorkspace(workspaceId: number, userId: number, role: "owner" | "member"): Promise<void> {
    await db
      .update(workspaceMembers)
      .set({ role })
      .where(and(eq(workspaceMembers.workspaceId, workspaceId), eq(workspaceMembers.userId, userId)));
  }

  async emailEmUsoPorOutro(email: string, userId: number): Promise<boolean> {
    const [outro] = await db
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.email, email), ne(users.id, userId)));
    return Boolean(outro);
  }

  // Convites pendentes (nao usados e nao expirados) para o workspace. Convite para
  // workspace novo (workspaceId nulo) aparece no workspace de quem convidou.
  async getConvitesPendentes(workspaceId: number): Promise<Token[]> {
    const membros = db
      .select({ userId: workspaceMembers.userId })
      .from(workspaceMembers)
      .where(eq(workspaceMembers.workspaceId, workspaceId));
    return db
      .select()
      .from(tokens)
      .where(
        and(
          eq(tokens.type, "invite"),
          isNull(tokens.usedAt),
          gt(tokens.expiresAt, new Date()),
          or(
            eq(tokens.workspaceId, workspaceId),
            // Convite antigo (sem workspace gravado) conta para o workspace de quem convidou;
            // convite para workspace novo nao entra.
            and(isNull(tokens.workspaceId), isNull(tokens.workspaceName), inArray(tokens.createdByUserId, membros)),
          ),
        ),
      )
      .orderBy(desc(tokens.createdAt));
  }

  async registrarAuditoria(entrada: InsertAuditLogEntry): Promise<void> {
    await db.insert(auditLog).values(entrada);
  }

  // Mais recentes primeiro; `before` = id da ultima linha recebida, para paginar.
  async getAuditoria(workspaceId: number, limit: number, before?: number) {
    const filtro = before
      ? and(eq(auditLog.workspaceId, workspaceId), lt(auditLog.id, before))
      : eq(auditLog.workspaceId, workspaceId);
    return db
      .select({ entrada: auditLog, actorName: users.name })
      .from(auditLog)
      .leftJoin(users, eq(users.id, auditLog.actorUserId))
      .where(filtro)
      .orderBy(desc(auditLog.id))
      .limit(limit);
  }

  // ---- Grupos de acesso e permissoes (DEV-443) ----

  // Permissoes efetivas do usuario no workspace: uniao dos grupos dele, com `*.write`
  // implicando `*.read`. Sem grupo = nenhuma permissao.
  async getPermissoesNoWorkspace(userId: number, workspaceId: number): Promise<string[]> {
    const linhas = await db
      .selectDistinct({ permission: accessGroupPermissions.permission })
      .from(userAccessGroups)
      .innerJoin(accessGroups, eq(accessGroups.id, userAccessGroups.groupId))
      .innerJoin(accessGroupPermissions, eq(accessGroupPermissions.groupId, accessGroups.id))
      .where(and(eq(userAccessGroups.userId, userId), eq(accessGroups.workspaceId, workspaceId)));
    return normalizarPermissoes(linhas.map((l) => l.permission));
  }

  async getGrupos(workspaceId: number): Promise<GrupoDeAcesso[]> {
    const grupos = await db
      .select()
      .from(accessGroups)
      .where(eq(accessGroups.workspaceId, workspaceId))
      .orderBy(desc(accessGroups.isSystem), asc(accessGroups.id));
    if (grupos.length === 0) return [];
    const ids = grupos.map((g) => g.id);
    const permissoes = await db
      .select()
      .from(accessGroupPermissions)
      .where(inArray(accessGroupPermissions.groupId, ids));
    const membros = await db
      .select({ groupId: userAccessGroups.groupId, total: count() })
      .from(userAccessGroups)
      .where(inArray(userAccessGroups.groupId, ids))
      .groupBy(userAccessGroups.groupId);
    return grupos.map((g) => ({
      id: g.id,
      name: g.name,
      isSystem: g.isSystem,
      permissions: normalizarPermissoes(permissoes.filter((p) => p.groupId === g.id).map((p) => p.permission)),
      memberCount: Number(membros.find((m) => m.groupId === g.id)?.total ?? 0),
    }));
  }

  async getGrupo(workspaceId: number, id: number): Promise<GrupoDeAcesso | undefined> {
    return (await this.getGrupos(workspaceId)).find((g) => g.id === id);
  }

  async getGrupoPorNome(workspaceId: number, name: string): Promise<GrupoDeAcesso | undefined> {
    return (await this.getGrupos(workspaceId)).find((g) => g.name === name);
  }

  async createGrupo(workspaceId: number, name: string, permissions: string[]): Promise<number> {
    return db.transaction(async (tx) => {
      const [grupo] = await tx.insert(accessGroups).values({ workspaceId, name }).returning();
      const lista = normalizarPermissoes(permissions);
      if (lista.length > 0) {
        await tx.insert(accessGroupPermissions).values(lista.map((permission) => ({ groupId: grupo.id, permission })));
      }
      return grupo.id;
    });
  }

  async updateGrupo(workspaceId: number, id: number, patch: { name?: string; permissions?: string[] }): Promise<void> {
    await db.transaction(async (tx) => {
      if (patch.name !== undefined) {
        await tx
          .update(accessGroups)
          .set({ name: patch.name })
          .where(and(eq(accessGroups.id, id), eq(accessGroups.workspaceId, workspaceId)));
      }
      if (patch.permissions !== undefined) {
        await tx.delete(accessGroupPermissions).where(eq(accessGroupPermissions.groupId, id));
        const lista = normalizarPermissoes(patch.permissions);
        if (lista.length > 0) {
          await tx.insert(accessGroupPermissions).values(lista.map((permission) => ({ groupId: id, permission })));
        }
      }
    });
  }

  async deleteGrupo(workspaceId: number, id: number): Promise<boolean> {
    const removidos = await db
      .delete(accessGroups)
      .where(and(eq(accessGroups.id, id), eq(accessGroups.workspaceId, workspaceId)))
      .returning();
    return removidos.length > 0;
  }

  async nomeDeGrupoEmUso(workspaceId: number, name: string, excetoId?: number): Promise<boolean> {
    const filtro = excetoId === undefined
      ? and(eq(accessGroups.workspaceId, workspaceId), eq(accessGroups.name, name))
      : and(eq(accessGroups.workspaceId, workspaceId), eq(accessGroups.name, name), ne(accessGroups.id, excetoId));
    const [found] = await db.select({ id: accessGroups.id }).from(accessGroups).where(filtro);
    return Boolean(found);
  }

  // Grupos de cada membro do workspace (userId -> groupIds, em ordem de id).
  async getGruposDosMembros(workspaceId: number): Promise<Map<number, number[]>> {
    const linhas = await db
      .select({ userId: userAccessGroups.userId, groupId: userAccessGroups.groupId })
      .from(userAccessGroups)
      .innerJoin(accessGroups, eq(accessGroups.id, userAccessGroups.groupId))
      .where(eq(accessGroups.workspaceId, workspaceId))
      .orderBy(asc(userAccessGroups.groupId));
    const mapa = new Map<number, number[]>();
    for (const l of linhas) {
      const lista = mapa.get(l.userId) ?? [];
      lista.push(l.groupId);
      mapa.set(l.userId, lista);
    }
    return mapa;
  }

  // Troca os grupos do usuario no workspace pelos informados (ja validados pela rota).
  async setGruposDoUsuario(workspaceId: number, userId: number, groupIds: number[]): Promise<void> {
    await db.transaction(async (tx) => {
      const doWorkspace = tx
        .select({ id: accessGroups.id })
        .from(accessGroups)
        .where(eq(accessGroups.workspaceId, workspaceId));
      await tx
        .delete(userAccessGroups)
        .where(and(eq(userAccessGroups.userId, userId), inArray(userAccessGroups.groupId, doWorkspace)));
      if (groupIds.length > 0) {
        await tx.insert(userAccessGroups).values(groupIds.map((groupId) => ({ userId, groupId })));
      }
    });
  }

  // Garante os grupos iniciais do workspace (idempotente). Usado pelo seed.
  async garantirGruposIniciais(workspaceId: number): Promise<Record<string, number>> {
    return db.transaction((tx) => criarGruposIniciais(tx, workspaceId));
  }
}

export type MembroDoWorkspace = User & { role: string };

export type GrupoDeAcesso = {
  id: number;
  name: string;
  isSystem: boolean;
  permissions: string[];
  memberCount: number;
};

type Transacao = Parameters<Parameters<typeof db.transaction>[0]>[0];

// Cria os grupos iniciais que faltam no workspace (isSystem = true). Permissoes so
// entram em grupo recem-criado: grupo ja existente (talvez editado) fica como esta.
// Devolve nome -> id dos tres grupos.
export async function criarGruposIniciais(tx: Transacao, workspaceId: number): Promise<Record<string, number>> {
  const ids: Record<string, number> = {};
  for (const inicial of GRUPOS_INICIAIS) {
    const [criado] = await tx
      .insert(accessGroups)
      .values({ workspaceId, name: inicial.name, isSystem: true })
      .onConflictDoNothing()
      .returning();
    if (criado) {
      await tx
        .insert(accessGroupPermissions)
        .values(inicial.permissions.map((permission) => ({ groupId: criado.id, permission })));
      ids[inicial.name] = criado.id;
    } else {
      const [existente] = await tx
        .select({ id: accessGroups.id })
        .from(accessGroups)
        .where(and(eq(accessGroups.workspaceId, workspaceId), eq(accessGroups.name, inicial.name)));
      ids[inicial.name] = existente.id;
    }
  }
  return ids;
}

export const storage = new DatabaseStorage();
