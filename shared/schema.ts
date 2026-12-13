import { pgTable, serial, varchar, integer, date, text, boolean, timestamp, index, jsonb, unique } from "drizzle-orm/pg-core";
import { relations } from "drizzle-orm";

// Workspace = um "lar". Dono de todos os dados financeiros (v2.0.0, DEV-435).
export const workspaces = pgTable("workspaces", {
  id: serial("id").primaryKey(),
  name: varchar("name", { length: 255 }).notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const categories = pgTable("categories", {
  id: serial("id").primaryKey(),
  workspaceId: integer("workspace_id").notNull().references(() => workspaces.id),
  name: varchar("name", { length: 255 }).notNull(),
  kind: varchar("kind", { length: 50 }).notNull(),
  monthlyBudgetCents: integer("monthly_budget_cents"),
}, (t) => [index("categories_workspace_id_idx").on(t.workspaceId)]);

export const paymentMethods = pgTable("payment_methods", {
  id: serial("id").primaryKey(),
  workspaceId: integer("workspace_id").notNull().references(() => workspaces.id),
  name: varchar("name", { length: 255 }).notNull(),
  type: varchar("type", { length: 50 }).notNull(),
  isCard: boolean("is_card").notNull().default(false),
  paidInMonth: boolean("paid_in_month").notNull().default(true),
  closingDay: integer("closing_day"),
  dueDay: integer("due_day"),
}, (t) => [index("payment_methods_workspace_id_idx").on(t.workspaceId)]);

export const recurrences = pgTable("recurrences", {
  id: serial("id").primaryKey(),
  workspaceId: integer("workspace_id").notNull().references(() => workspaces.id),
  description: text("description").notNull(),
  type: varchar("type", { length: 50 }).notNull(),
  group: varchar("group", { length: 50 }).notNull(),
  amountCents: integer("amount_cents").notNull(),
  categoryId: integer("category_id").references(() => categories.id),
  paymentMethodId: integer("payment_method_id").references(() => paymentMethods.id),
  startDate: date("start_date").notNull(),
  endDate: date("end_date"),
  dayOfMonth: integer("day_of_month").notNull(),
  installmentTotal: integer("installment_total"),
  status: varchar("status", { length: 50 }).notNull(),
}, (t) => [index("recurrences_workspace_id_idx").on(t.workspaceId)]);

export const transactions = pgTable("transactions", {
  id: serial("id").primaryKey(),
  workspaceId: integer("workspace_id").notNull().references(() => workspaces.id),
  date: date("date").notNull(),
  description: text("description").notNull(),
  type: varchar("type", { length: 50 }).notNull(),
  amountCents: integer("amount_cents").notNull(),
  categoryId: integer("category_id").references(() => categories.id),
  paymentMethodId: integer("payment_method_id").references(() => paymentMethods.id),
  group: varchar("group", { length: 50 }).notNull(),
  installmentGroupId: varchar("installment_group_id", { length: 255 }),
  installmentIndex: integer("installment_index"),
  installmentTotal: integer("installment_total"),
  recurrenceId: integer("recurrence_id").references(() => recurrences.id),
  isPaid: boolean("is_paid").notNull().default(false),
  paidAt: date("paid_at"),
}, (t) => [index("transactions_workspace_id_idx").on(t.workspaceId)]);

export const goals = pgTable("goals", {
  id: serial("id").primaryKey(),
  workspaceId: integer("workspace_id").notNull().references(() => workspaces.id),
  name: varchar("name", { length: 255 }).notNull(),
  targetCents: integer("target_cents").notNull(),
}, (t) => [index("goals_workspace_id_idx").on(t.workspaceId)]);

export const goalContributions = pgTable("goal_contributions", {
  id: serial("id").primaryKey(),
  goalId: integer("goal_id").references(() => goals.id).notNull(),
  date: date("date").notNull(),
  amountCents: integer("amount_cents").notNull(),
});

export const reserves = pgTable("reserves", {
  id: serial("id").primaryKey(),
  workspaceId: integer("workspace_id").notNull().references(() => workspaces.id),
  name: varchar("name", { length: 255 }).notNull().default("Reserva de Emergência"),
}, (t) => [index("reserves_workspace_id_idx").on(t.workspaceId)]);

export const reserveContributions = pgTable("reserve_contributions", {
  id: serial("id").primaryKey(),
  reserveId: integer("reserve_id").references(() => reserves.id).notNull(),
  date: date("date").notNull(),
  amountCents: integer("amount_cents").notNull(),
});

export const investments = pgTable("investments", {
  id: serial("id").primaryKey(),
  workspaceId: integer("workspace_id").notNull().references(() => workspaces.id),
  name: varchar("name", { length: 255 }).notNull(),
}, (t) => [index("investments_workspace_id_idx").on(t.workspaceId)]);

export const investmentContributions = pgTable("investment_contributions", {
  id: serial("id").primaryKey(),
  investmentId: integer("investment_id").references(() => investments.id).notNull(),
  date: date("date").notNull(),
  amountCents: integer("amount_cents").notNull(),
});

export const users = pgTable("users", {
  id: serial("id").primaryKey(),
  email: varchar("email", { length: 255 }).notNull().unique(),
  passwordHash: varchar("password_hash", { length: 255 }).notNull(),
  name: varchar("name", { length: 255 }).notNull(),
  isAdmin: boolean("is_admin").notNull().default(false),
  status: varchar("status", { length: 20 }).notNull().default("active"),
  lastLoginAt: timestamp("last_login_at"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// Vinculo usuario <-> workspace. Na v2.0.0 cada usuario pertence a um so workspace.
export const workspaceMembers = pgTable("workspace_members", {
  id: serial("id").primaryKey(),
  workspaceId: integer("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
  userId: integer("user_id").notNull().unique().references(() => users.id, { onDelete: "cascade" }),
  role: varchar("role", { length: 20 }).notNull().default("member"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (t) => [index("workspace_members_workspace_id_idx").on(t.workspaceId)]);

// DEV-443: grupos de acesso por workspace. O usuario recebe permissoes so pelos grupos
// a que pertence (catalogo em shared/permissoes.ts). Grupos iniciais tem isSystem = true.
export const accessGroups = pgTable("access_groups", {
  id: serial("id").primaryKey(),
  workspaceId: integer("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
  name: varchar("name", { length: 100 }).notNull(),
  isSystem: boolean("is_system").notNull().default(false),
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (t) => [unique("access_groups_workspace_id_name_unique").on(t.workspaceId, t.name)]);

export const accessGroupPermissions = pgTable("access_group_permissions", {
  id: serial("id").primaryKey(),
  groupId: integer("group_id").notNull().references(() => accessGroups.id, { onDelete: "cascade" }),
  permission: varchar("permission", { length: 50 }).notNull(),
}, (t) => [unique("access_group_permissions_group_id_permission_unique").on(t.groupId, t.permission)]);

// Vinculo usuario <-> grupo. Grupo e usuario sao do mesmo workspace (garantido na aplicacao).
export const userAccessGroups = pgTable("user_access_groups", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  groupId: integer("group_id").notNull().references(() => accessGroups.id, { onDelete: "cascade" }),
}, (t) => [
  unique("user_access_groups_user_id_group_id_unique").on(t.userId, t.groupId),
  index("user_access_groups_group_id_idx").on(t.groupId),
]);

export const tokens = pgTable("tokens", {
  id: serial("id").primaryKey(),
  email: varchar("email", { length: 255 }).notNull(),
  tokenHash: varchar("token_hash", { length: 255 }).notNull(),
  type: varchar("type", { length: 20 }).notNull(),
  userId: integer("user_id").references(() => users.id, { onDelete: "cascade" }),
  createdByUserId: integer("created_by_user_id").references(() => users.id, { onDelete: "set null" }),
  // DEV-443, so em convites: workspace e grupo de destino. workspaceId nulo com
  // workspaceName preenchido = convite para criar workspace novo (so admin da plataforma).
  workspaceId: integer("workspace_id").references(() => workspaces.id, { onDelete: "cascade" }),
  groupId: integer("group_id").references(() => accessGroups.id, { onDelete: "set null" }),
  workspaceName: varchar("workspace_name", { length: 255 }),
  expiresAt: timestamp("expires_at").notNull(),
  usedAt: timestamp("used_at"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// DEV-436: refresh tokens rotativos do login por token (PWA e app). So o hash fica no banco.
export const refreshTokens = pgTable("refresh_tokens", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").references(() => users.id, { onDelete: "cascade" }).notNull(),
  tokenHash: varchar("token_hash", { length: 64 }).notNull().unique(),
  familyId: varchar("family_id", { length: 64 }).notNull(),
  deviceName: varchar("device_name", { length: 100 }),
  expiresAt: timestamp("expires_at").notNull(),
  lastUsedAt: timestamp("last_used_at"),
  revokedAt: timestamp("revoked_at"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (t) => ({
  userIdx: index("refresh_tokens_user_id_idx").on(t.userId),
  familyIdx: index("refresh_tokens_family_id_idx").on(t.familyId),
}));

// DEV-445: trilha de auditoria das acoes de governanca de acesso e de conta.
// Ator e workspace ficam nulos se forem excluidos (historico preservado). metadata nunca
// leva senha, token ou hash (docs/canonicos/RULES.md).
export const auditLog = pgTable("audit_log", {
  id: serial("id").primaryKey(),
  workspaceId: integer("workspace_id").references(() => workspaces.id, { onDelete: "set null" }),
  actorUserId: integer("actor_user_id").references(() => users.id, { onDelete: "set null" }),
  action: varchar("action", { length: 50 }).notNull(),
  targetType: varchar("target_type", { length: 20 }).notNull(),
  targetId: varchar("target_id", { length: 64 }),
  metadata: jsonb("metadata"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (t) => [index("audit_log_workspace_id_idx").on(t.workspaceId)]);

export const workspacesRelations = relations(workspaces, ({ many }) => ({
  members: many(workspaceMembers),
}));

export const workspaceMembersRelations = relations(workspaceMembers, ({ one }) => ({
  workspace: one(workspaces, {
    fields: [workspaceMembers.workspaceId],
    references: [workspaces.id],
  }),
  user: one(users, {
    fields: [workspaceMembers.userId],
    references: [users.id],
  }),
}));

export const categoriesRelations = relations(categories, ({ many }) => ({
  transactions: many(transactions),
  recurrences: many(recurrences),
}));

export const paymentMethodsRelations = relations(paymentMethods, ({ many }) => ({
  transactions: many(transactions),
  recurrences: many(recurrences),
}));

export const recurrencesRelations = relations(recurrences, ({ many, one }) => ({
  category: one(categories, {
    fields: [recurrences.categoryId],
    references: [categories.id],
  }),
  paymentMethod: one(paymentMethods, {
    fields: [recurrences.paymentMethodId],
    references: [paymentMethods.id],
  }),
  transactions: many(transactions),
}));

export const transactionsRelations = relations(transactions, ({ one }) => ({
  category: one(categories, {
    fields: [transactions.categoryId],
    references: [categories.id],
  }),
  paymentMethod: one(paymentMethods, {
    fields: [transactions.paymentMethodId],
    references: [paymentMethods.id],
  }),
  recurrence: one(recurrences, {
    fields: [transactions.recurrenceId],
    references: [recurrences.id],
  }),
}));

export const goalsRelations = relations(goals, ({ many }) => ({
  contributions: many(goalContributions),
}));

export const goalContributionsRelations = relations(goalContributions, ({ one }) => ({
  goal: one(goals, {
    fields: [goalContributions.goalId],
    references: [goals.id],
  }),
}));

export const reservesRelations = relations(reserves, ({ many }) => ({
  contributions: many(reserveContributions),
}));

export const reserveContributionsRelations = relations(reserveContributions, ({ one }) => ({
  reserve: one(reserves, {
    fields: [reserveContributions.reserveId],
    references: [reserves.id],
  }),
}));

export const investmentsRelations = relations(investments, ({ many }) => ({
  contributions: many(investmentContributions),
}));

export const investmentContributionsRelations = relations(investmentContributions, ({ one }) => ({
  investment: one(investments, {
    fields: [investmentContributions.investmentId],
    references: [investments.id],
  }),
}));

export type Workspace = typeof workspaces.$inferSelect;
export type InsertWorkspace = typeof workspaces.$inferInsert;
export type WorkspaceMember = typeof workspaceMembers.$inferSelect;
export type InsertWorkspaceMember = typeof workspaceMembers.$inferInsert;
export type Category = typeof categories.$inferSelect;
export type InsertCategory = typeof categories.$inferInsert;
export type PaymentMethod = typeof paymentMethods.$inferSelect;
export type InsertPaymentMethod = typeof paymentMethods.$inferInsert;
export type Recurrence = typeof recurrences.$inferSelect;
export type InsertRecurrence = typeof recurrences.$inferInsert;
export type Transaction = typeof transactions.$inferSelect;
export type InsertTransaction = typeof transactions.$inferInsert;
export type Goal = typeof goals.$inferSelect;
export type InsertGoal = typeof goals.$inferInsert;
export type GoalContribution = typeof goalContributions.$inferSelect;
export type InsertGoalContribution = typeof goalContributions.$inferInsert;
export type Reserve = typeof reserves.$inferSelect;
export type InsertReserve = typeof reserves.$inferInsert;
export type ReserveContribution = typeof reserveContributions.$inferSelect;
export type InsertReserveContribution = typeof reserveContributions.$inferInsert;
export type Investment = typeof investments.$inferSelect;
export type InsertInvestment = typeof investments.$inferInsert;
export type InvestmentContribution = typeof investmentContributions.$inferSelect;
export type InsertInvestmentContribution = typeof investmentContributions.$inferInsert;
export type User = typeof users.$inferSelect;
export type InsertUser = typeof users.$inferInsert;
export type Token = typeof tokens.$inferSelect;
export type AuditLogEntry = typeof auditLog.$inferSelect;
export type InsertAuditLogEntry = typeof auditLog.$inferInsert;
export type InsertToken = typeof tokens.$inferInsert;
export type RefreshToken = typeof refreshTokens.$inferSelect;
export type InsertRefreshToken = typeof refreshTokens.$inferInsert;
export type AccessGroup = typeof accessGroups.$inferSelect;
export type InsertAccessGroup = typeof accessGroups.$inferInsert;
export type UserStatus = "active" | "blocked";
export type WorkspaceRole = "owner" | "member";
