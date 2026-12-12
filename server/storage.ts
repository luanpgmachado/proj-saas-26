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
} from "@shared/schema";
import { db, pool } from "./db";
import { eq, and, gte, lte, isNotNull, isNull } from "drizzle-orm";

class HttpError extends Error {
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

export interface IStorage {
  getCategories(): Promise<Category[]>;
  createCategory(category: InsertCategory): Promise<Category>;
  updateCategory(id: number, category: Partial<InsertCategory>): Promise<Category | undefined>;
  deleteCategory(id: number): Promise<boolean>;
  getPaymentMethods(): Promise<PaymentMethod[]>;
  createPaymentMethod(method: InsertPaymentMethod): Promise<PaymentMethod>;
  updatePaymentMethod(id: number, method: Partial<InsertPaymentMethod>): Promise<PaymentMethod | undefined>;
  deletePaymentMethod(id: number): Promise<boolean>;
  getTransactions(filters: { month?: string; categoryId?: number; methodId?: number; type?: string; group?: string }): Promise<Transaction[]>;
  createTransaction(transaction: InsertTransaction): Promise<Transaction>;
  updateTransaction(id: number, transaction: Partial<InsertTransaction>): Promise<Transaction | undefined>;
  deleteTransaction(id: number): Promise<boolean>;
  getRecurrences(): Promise<Recurrence[]>;
  createRecurrence(recurrence: InsertRecurrence): Promise<Recurrence>;
  updateRecurrence(id: number, recurrence: Partial<InsertRecurrence>): Promise<Recurrence | undefined>;
  deleteRecurrence(id: number): Promise<{ deletedUnpaidTransactions: number; detachedPaidTransactions: number } | undefined>;
  generateRecurrenceTransactions(month: string): Promise<Transaction[]>;
  getMonthSummary(month: string): Promise<{ entriesCents: number; exitsCents: number; paidExitsCents: number; balanceCents: number; realBalanceCents: number }>;
  getCategorySpend(month: string): Promise<{ categoryId: number; categoryName: string; budgetCents: number | null; spentCents: number; diffCents: number }[]>;
  getGoals(): Promise<(Goal & { currentCents: number; progressPercent: number })[]>;
  createGoal(goal: InsertGoal): Promise<Goal>;
  updateGoal(id: number, goal: Partial<InsertGoal>): Promise<Goal | undefined>;
  deleteGoal(id: number): Promise<boolean>;
  getGoalContributions(goalId: number): Promise<GoalContribution[]>;
  createGoalContribution(contribution: InsertGoalContribution): Promise<GoalContribution>;
  deleteGoalContribution(id: number): Promise<boolean>;
  getReserve(): Promise<(Reserve & { currentCents: number }) | undefined>;
  createReserve(reserve: InsertReserve): Promise<Reserve>;
  updateReserve(id: number, reserve: Partial<InsertReserve>): Promise<Reserve | undefined>;
  deleteReserve(id: number): Promise<boolean>;
  getReserveContributions(): Promise<ReserveContribution[]>;
  createReserveContribution(contribution: InsertReserveContribution): Promise<ReserveContribution>;
  deleteReserveContribution(id: number): Promise<boolean>;
  getInvestments(): Promise<(Investment & { currentCents: number })[]>;
  createInvestment(investment: InsertInvestment): Promise<Investment>;
  updateInvestment(id: number, investment: Partial<InsertInvestment>): Promise<Investment | undefined>;
  deleteInvestment(id: number): Promise<boolean>;
  getInvestmentContributions(investmentId: number): Promise<InvestmentContribution[]>;
  createInvestmentContribution(contribution: InsertInvestmentContribution): Promise<InvestmentContribution>;
  deleteInvestmentContribution(id: number): Promise<boolean>;
  getAnnualSummary(year: string): Promise<{ month: string; entriesCents: number; exitsCents: number; balanceCents: number }[]>;
}

export class DatabaseStorage implements IStorage {
  // Ponte temporaria da DEV-435 (v2.0.0). Enquanto as consultas nao sao escopadas
  // pelo workspace do usuario autenticado (DEV-437), toda escrita financeira vai
  // para o unico workspace existente ("Família", criado pela migracao 0001 ou
  // pelo seed). Com mais de um workspace a ponte recusa, para nunca gravar no
  // workspace errado.
  async getWorkspacePadraoId(): Promise<number> {
    const existentes = await db.select({ id: workspaces.id }).from(workspaces).orderBy(workspaces.id).limit(2);
    if (existentes.length === 0) {
      throw new HttpError(500, "Nenhum workspace cadastrado. Rode a migração 0001 ou o seed.");
    }
    if (existentes.length > 1) {
      throw new HttpError(500, "Há mais de um workspace e o escopo por usuário ainda não existe (DEV-437).");
    }
    return existentes[0].id;
  }

  private async generateRecurrenceTransactionsForMonth(month: string, recurrenceId?: number): Promise<Transaction[]> {
    const parsed = parseYearMonth(month);
    if (!parsed) {
      throw new Error("month inválido. Use YYYY-MM.");
    }
    const { year, month: monthNum } = parsed;
    const lastDay = getLastDayOfMonth(year, monthNum);
    const monthStart = toIsoDate(year, monthNum, 1);
    const monthEnd = toIsoDate(year, monthNum, lastDay);

    const activeCondition = recurrenceId === undefined
      ? eq(recurrences.status, "active")
      : and(eq(recurrences.status, "active"), eq(recurrences.id, recurrenceId));

    const activeRecurrences = await db
      .select()
      .from(recurrences)
      .where(activeCondition);

    const existingConditions = [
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
      await this.generateRecurrenceTransactionsForMonth(month, recurrence.id);
    }
  }

  async getCategories(): Promise<Category[]> {
    return db.select().from(categories);
  }

  async createCategory(category: SemWorkspace<InsertCategory>): Promise<Category> {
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
      workspaceId: await this.getWorkspacePadraoId(),
    };

    const [created] = await db.insert(categories).values(normalized).returning();
    return created;
  }

  async updateCategory(id: number, category: Partial<InsertCategory>): Promise<Category | undefined> {
    const [existing] = await db.select().from(categories).where(eq(categories.id, id));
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

    const [updated] = await db.update(categories).set(patch).where(eq(categories.id, id)).returning();
    return updated;
  }

  async deleteCategory(id: number): Promise<boolean> {
    const [txn] = await db
      .select({ id: transactions.id })
      .from(transactions)
      .where(eq(transactions.categoryId, id))
      .limit(1);
    if (txn) {
      throw new HttpError(409, "Categoria em uso por lançamentos. Remova/edite os lançamentos antes de excluir.");
    }

    const [rec] = await db
      .select({ id: recurrences.id })
      .from(recurrences)
      .where(eq(recurrences.categoryId, id))
      .limit(1);
    if (rec) {
      throw new HttpError(409, "Categoria em uso por recorrências. Remova/edite as recorrências antes de excluir.");
    }

    const result = await db.delete(categories).where(eq(categories.id, id)).returning();
    return result.length > 0;
  }

  async getPaymentMethods(): Promise<PaymentMethod[]> {
    return db.select().from(paymentMethods);
  }

  async createPaymentMethod(method: SemWorkspace<InsertPaymentMethod>): Promise<PaymentMethod> {
    const workspaceId = await this.getWorkspacePadraoId();
    const [created] = await db.insert(paymentMethods).values({ ...semWorkspaceId(method), workspaceId }).returning();
    return created;
  }

  async updatePaymentMethod(id: number, method: Partial<InsertPaymentMethod>): Promise<PaymentMethod | undefined> {
    const [updated] = await db.update(paymentMethods).set(semWorkspaceId(method)).where(eq(paymentMethods.id, id)).returning();
    return updated;
  }

  async deletePaymentMethod(id: number): Promise<boolean> {
    const result = await db.delete(paymentMethods).where(eq(paymentMethods.id, id)).returning();
    return result.length > 0;
  }

  async getTransactions(filters: { month?: string; categoryId?: number; methodId?: number; type?: string; group?: string }): Promise<Transaction[]> {
    let query = db.select().from(transactions);
    const conditions = [];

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

    if (conditions.length > 0) {
      return db.select().from(transactions).where(and(...conditions));
    }
    return db.select().from(transactions);
  }

  async createTransaction(transaction: SemWorkspace<InsertTransaction>): Promise<Transaction> {
    const normalized: InsertTransaction = {
      ...semWorkspaceId(transaction),
      workspaceId: await this.getWorkspacePadraoId(),
    };

    const tipoFinal = normalized.type as any as string;
    if (!transactionTypes.has(tipoFinal)) {
      throw new HttpError(400, "type inválido");
    }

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

  async updateTransaction(id: number, transaction: Partial<InsertTransaction>): Promise<Transaction | undefined> {
    const [existing] = await db.select().from(transactions).where(eq(transactions.id, id));
    if (!existing) return undefined;

    const normalizedPatch: Partial<InsertTransaction> = { ...semWorkspaceId(transaction) };

    const tipoFinal = (normalizedPatch.type ?? existing.type) as any as string;
    if (!transactionTypes.has(tipoFinal)) {
      throw new HttpError(400, "type inválido");
    }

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

    const [updated] = await db.update(transactions).set(normalizedPatch).where(eq(transactions.id, id)).returning();
    return updated;
  }

  async deleteTransaction(id: number): Promise<boolean> {
    const result = await db.delete(transactions).where(eq(transactions.id, id)).returning();
    return result.length > 0;
  }

  async getRecurrences(): Promise<Recurrence[]> {
    const result = await db.select().from(recurrences);
    return result.map((r) => ({
      ...r,
      status: r.status === "canceled" ? "paused" : r.status,
    }));
  }

  async createRecurrence(recurrence: SemWorkspace<InsertRecurrence>): Promise<Recurrence> {
    const normalized = {
      ...semWorkspaceId(recurrence),
      workspaceId: await this.getWorkspacePadraoId(),
      description: normalizeRecurrenceText(recurrence.description) ?? "",
      status: normalizeRecurrenceStatus((recurrence as any).status) ?? (recurrence as any).status,
    };
    assertRecurrenceRules(normalized);
    const [created] = await db.insert(recurrences).values(normalized).returning();
    await this.executarGeracaoAutomaticaRecorrencia(created);

    return created;
  }

  async updateRecurrence(id: number, recurrence: Partial<InsertRecurrence>): Promise<Recurrence | undefined> {
    const [existing] = await db.select().from(recurrences).where(eq(recurrences.id, id));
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

    const [updated] = await db.update(recurrences).set(normalizedPatch).where(eq(recurrences.id, id)).returning();
    if (updated) {
      await this.executarGeracaoAutomaticaRecorrencia(updated);
    }
    return updated;
  }

  async deleteRecurrence(id: number): Promise<{ deletedUnpaidTransactions: number; detachedPaidTransactions: number } | undefined> {
    return db.transaction(async (tx) => {
      const [existing] = await tx.select({ id: recurrences.id }).from(recurrences).where(eq(recurrences.id, id));
      if (!existing) return undefined;

      const detached = await tx
        .update(transactions)
        .set({ recurrenceId: null })
        .where(and(eq(transactions.recurrenceId, id), eq(transactions.isPaid, true)))
        .returning({ id: transactions.id });

      const deleted = await tx
        .delete(transactions)
        .where(and(eq(transactions.recurrenceId, id), eq(transactions.isPaid, false)))
        .returning({ id: transactions.id });

      await tx.delete(recurrences).where(eq(recurrences.id, id));

      return { deletedUnpaidTransactions: deleted.length, detachedPaidTransactions: detached.length };
    });
  }

  async generateRecurrenceTransactions(month: string): Promise<Transaction[]> {
    return this.generateRecurrenceTransactionsForMonth(month);
  }

  async getMonthSummary(month: string): Promise<{ entriesCents: number; exitsCents: number; paidExitsCents: number; balanceCents: number; realBalanceCents: number }> {
    const txns = await this.getTransactions({ month });
    const entriesCents = txns.filter((t) => t.type === "entry").reduce((acc, t) => acc + t.amountCents, 0);
    const exitsCents = txns.filter((t) => t.type === "exit").reduce((acc, t) => acc + t.amountCents, 0);
    const paidExitsCents = txns
      .filter((t) => t.type === "exit" && t.isPaid)
      .reduce((acc, t) => acc + t.amountCents, 0);
    const balanceCents = entriesCents - exitsCents;
    const realBalanceCents = entriesCents - paidExitsCents;
    return { entriesCents, exitsCents, paidExitsCents, balanceCents, realBalanceCents };
  }

  async getCategorySpend(month: string): Promise<{ categoryId: number; categoryName: string; budgetCents: number | null; spentCents: number; diffCents: number }[]> {
    const cats = await this.getCategories();
    const txns = await this.getTransactions({ month, type: "exit" });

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

  async getGoals(): Promise<(Goal & { currentCents: number; progressPercent: number })[]> {
    const allGoals = await db.select().from(goals);
    const result = [];
    for (const goal of allGoals) {
      const contributions = await db.select().from(goalContributions).where(eq(goalContributions.goalId, goal.id));
      const currentCents = contributions.reduce((acc, c) => acc + c.amountCents, 0);
      const progressPercent = goal.targetCents > 0 ? Math.round((currentCents / goal.targetCents) * 100) : 0;
      result.push({ ...goal, currentCents, progressPercent });
    }
    return result;
  }

  async createGoal(goal: SemWorkspace<InsertGoal>): Promise<Goal> {
    const workspaceId = await this.getWorkspacePadraoId();
    const [created] = await db.insert(goals).values({ ...semWorkspaceId(goal), workspaceId }).returning();
    return created;
  }

  async updateGoal(id: number, goal: Partial<InsertGoal>): Promise<Goal | undefined> {
    const [updated] = await db.update(goals).set(semWorkspaceId(goal)).where(eq(goals.id, id)).returning();
    return updated;
  }

  async deleteGoal(id: number): Promise<boolean> {
    await db.delete(goalContributions).where(eq(goalContributions.goalId, id));
    const result = await db.delete(goals).where(eq(goals.id, id)).returning();
    return result.length > 0;
  }

  async getGoalContributions(goalId: number): Promise<GoalContribution[]> {
    return db.select().from(goalContributions).where(eq(goalContributions.goalId, goalId));
  }

  async createGoalContribution(contribution: InsertGoalContribution): Promise<GoalContribution> {
    const [created] = await db.insert(goalContributions).values(contribution).returning();
    return created;
  }

  async deleteGoalContribution(id: number): Promise<boolean> {
    const result = await db.delete(goalContributions).where(eq(goalContributions.id, id)).returning();
    return result.length > 0;
  }

  async getReserve(): Promise<(Reserve & { currentCents: number }) | undefined> {
    const [reserve] = await db.select().from(reserves).limit(1);
    if (!reserve) return undefined;
    const contributions = await db.select().from(reserveContributions).where(eq(reserveContributions.reserveId, reserve.id));
    const currentCents = contributions.reduce((acc, c) => acc + c.amountCents, 0);
    return { ...reserve, currentCents };
  }

  async createReserve(reserve: SemWorkspace<InsertReserve>): Promise<Reserve> {
    const workspaceId = await this.getWorkspacePadraoId();
    const [created] = await db.insert(reserves).values({ ...semWorkspaceId(reserve), workspaceId }).returning();
    return created;
  }

  async updateReserve(id: number, reserve: Partial<InsertReserve>): Promise<Reserve | undefined> {
    const [updated] = await db.update(reserves).set(semWorkspaceId(reserve)).where(eq(reserves.id, id)).returning();
    return updated;
  }

  async deleteReserve(id: number): Promise<boolean> {
    await db.delete(reserveContributions).where(eq(reserveContributions.reserveId, id));
    const result = await db.delete(reserves).where(eq(reserves.id, id)).returning();
    return result.length > 0;
  }

  async getReserveContributions(): Promise<ReserveContribution[]> {
    const reserve = await this.getReserve();
    if (!reserve) return [];
    return db.select().from(reserveContributions).where(eq(reserveContributions.reserveId, reserve.id));
  }

  async createReserveContribution(contribution: InsertReserveContribution): Promise<ReserveContribution> {
    const [created] = await db.insert(reserveContributions).values(contribution).returning();
    return created;
  }

  async deleteReserveContribution(id: number): Promise<boolean> {
    const result = await db.delete(reserveContributions).where(eq(reserveContributions.id, id)).returning();
    return result.length > 0;
  }

  async getInvestments(): Promise<(Investment & { currentCents: number })[]> {
    const allInvestments = await db.select().from(investments);
    const result = [];
    for (const inv of allInvestments) {
      const contributions = await db.select().from(investmentContributions).where(eq(investmentContributions.investmentId, inv.id));
      const currentCents = contributions.reduce((acc, c) => acc + c.amountCents, 0);
      result.push({ ...inv, currentCents });
    }
    return result;
  }

  async createInvestment(investment: SemWorkspace<InsertInvestment>): Promise<Investment> {
    const workspaceId = await this.getWorkspacePadraoId();
    const [created] = await db.insert(investments).values({ ...semWorkspaceId(investment), workspaceId }).returning();
    return created;
  }

  async updateInvestment(id: number, investment: Partial<InsertInvestment>): Promise<Investment | undefined> {
    const [updated] = await db.update(investments).set(semWorkspaceId(investment)).where(eq(investments.id, id)).returning();
    return updated;
  }

  async deleteInvestment(id: number): Promise<boolean> {
    await db.delete(investmentContributions).where(eq(investmentContributions.investmentId, id));
    const result = await db.delete(investments).where(eq(investments.id, id)).returning();
    return result.length > 0;
  }

  async getInvestmentContributions(investmentId: number): Promise<InvestmentContribution[]> {
    return db.select().from(investmentContributions).where(eq(investmentContributions.investmentId, investmentId));
  }

  async createInvestmentContribution(contribution: InsertInvestmentContribution): Promise<InvestmentContribution> {
    const [created] = await db.insert(investmentContributions).values(contribution).returning();
    return created;
  }

  async deleteInvestmentContribution(id: number): Promise<boolean> {
    const result = await db.delete(investmentContributions).where(eq(investmentContributions.id, id)).returning();
    return result.length > 0;
  }

  async getAnnualSummary(year: string): Promise<{ month: string; entriesCents: number; exitsCents: number; balanceCents: number }[]> {
    const result = [];
    for (let m = 1; m <= 12; m++) {
      const month = `${year}-${m.toString().padStart(2, "0")}`;
      const { entriesCents, exitsCents, balanceCents } = await this.getMonthSummary(month);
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

  // Todo usuario novo entra no workspace atual como membro (ponte da DEV-435; o
  // convite com workspace e grupo de destino vem na DEV-443).
  async createUser(user: InsertUser): Promise<User> {
    const workspaceId = await this.getWorkspacePadraoId();
    return db.transaction(async (tx) => {
      const [created] = await tx.insert(users).values(user).returning();
      await tx.insert(workspaceMembers).values({ workspaceId, userId: created.id, role: "member" });
      return created;
    });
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

  async updateUser(id: number, patch: { name?: string; isAdmin?: boolean }): Promise<User | undefined> {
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
}

export const storage = new DatabaseStorage();
