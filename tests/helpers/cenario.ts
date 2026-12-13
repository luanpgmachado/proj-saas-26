import request from "supertest";
import { sql } from "drizzle-orm";
import { app } from "../../server/app";
import { db, pool } from "../../server/db";
import { hashPassword } from "../../server/passwords";
import { urlBancoDeTeste } from "../setup/bancoDeTeste";
import {
  workspaces,
  workspaceMembers,
  users,
  categories,
  paymentMethods,
  recurrences,
  transactions,
  goals,
  goalContributions,
  reserves,
  reserveContributions,
  investments,
  investmentContributions,
  userAccessGroups,
} from "@shared/schema";
import { criarGruposIniciais } from "../../server/storage";
import { GRUPO_ADMINISTRADOR, GRUPO_MEMBRO } from "@shared/permissoes";

// Segunda guarda, ja dentro do worker: o pool de server/db.ts precisa estar no banco de teste.
urlBancoDeTeste();

export const SENHA = "senha-de-teste-123";
export const MES = "2026-03";
export const ANO = "2026";
// Mes sem lancamento gerado da recorrencia de A (para testar /recurrences/generate).
export const MES_SEM_GERACAO = "2026-05";

const TABELAS = [
  "audit_log",
  "refresh_tokens",
  "investment_contributions",
  "investments",
  "reserve_contributions",
  "reserves",
  "goal_contributions",
  "goals",
  "transactions",
  "recurrences",
  "payment_methods",
  "categories",
  "tokens",
  "user_access_groups",
  "access_group_permissions",
  "access_groups",
  "workspace_members",
  "users",
  "workspaces",
];

let hashSenha: string | undefined;

export async function limparBanco() {
  await db.execute(sql.raw(`TRUNCATE TABLE ${TABELAS.join(", ")} RESTART IDENTITY CASCADE`));
  await db.execute(sql.raw(`DO $$ BEGIN IF to_regclass('public.session') IS NOT NULL THEN DELETE FROM session; END IF; END $$`));
}

export async function encerrarBanco() {
  await pool.end();
}

/** Grupos iniciais (Administrador, Membro, Leitor) do workspace: nome -> id. */
export async function gruposIniciais(workspaceId: number) {
  return db.transaction((tx) => criarGruposIniciais(tx, workspaceId));
}

/** Usuario no workspace, nos grupos indicados (DEV-443). */
export async function criarUsuario(
  email: string,
  name: string,
  workspaceId: number,
  role: "owner" | "member",
  groupIds: number[],
) {
  hashSenha ??= await hashPassword(SENHA);
  const [user] = await db.insert(users).values({ email, name, passwordHash: hashSenha }).returning();
  await db.insert(workspaceMembers).values({ workspaceId, userId: user.id, role });
  for (const groupId of groupIds) {
    await db.insert(userAccessGroups).values({ userId: user.id, groupId });
  }
  return user;
}

/**
 * Dois lares:
 * - workspace A: usuarios A (owner, grupo Administrador) e A2 (member, grupo Membro, o
 *   "casal" que ve os mesmos dados);
 * - workspace B: usuario B (owner, grupo Administrador).
 * Os dados financeiros de A sao gravados direto no banco, no workspace A, para que
 * os testes de B nao dependam da criacao via API.
 */
export async function montarCenario() {
  await limparBanco();

  const [wsA] = await db.insert(workspaces).values({ name: "Casa A" }).returning();
  const [wsB] = await db.insert(workspaces).values({ name: "Casa B" }).returning();

  // Grupos iniciais em cada workspace: donos no Administrador, A2 no Membro.
  const gruposA = await gruposIniciais(wsA.id);
  const gruposB = await gruposIniciais(wsB.id);

  const usuarioA = await criarUsuario("a@teste.local", "Usuário A", wsA.id, "owner", [gruposA[GRUPO_ADMINISTRADOR]]);
  const usuarioA2 = await criarUsuario("a2@teste.local", "Usuário A2", wsA.id, "member", [gruposA[GRUPO_MEMBRO]]);
  const usuarioB = await criarUsuario("b@teste.local", "Usuário B", wsB.id, "owner", [gruposB[GRUPO_ADMINISTRADOR]]);

  const [categoria] = await db
    .insert(categories)
    .values({ workspaceId: wsA.id, name: "Mercado A", kind: "expense", monthlyBudgetCents: 80000 })
    .returning();
  const [metodo] = await db
    .insert(paymentMethods)
    .values({ workspaceId: wsA.id, name: "Cartão A", type: "credit", isCard: true, paidInMonth: false, closingDay: 1, dueDay: 10 })
    .returning();
  const [recorrencia] = await db
    .insert(recurrences)
    .values({
      workspaceId: wsA.id,
      description: "Aluguel A",
      type: "exit",
      group: "fixed",
      amountCents: 150000,
      categoryId: categoria.id,
      paymentMethodId: metodo.id,
      startDate: "2026-01-01",
      dayOfMonth: 5,
      status: "active",
    })
    .returning();
  const [saida] = await db
    .insert(transactions)
    .values({
      workspaceId: wsA.id,
      date: `${MES}-10`,
      description: "Compra A",
      type: "exit",
      amountCents: 12345,
      categoryId: categoria.id,
      paymentMethodId: metodo.id,
      group: "fixed",
      isPaid: true,
      paidAt: `${MES}-10`,
    })
    .returning();
  const [entrada] = await db
    .insert(transactions)
    .values({
      workspaceId: wsA.id,
      date: `${MES}-05`,
      description: "Salário A",
      type: "entry",
      amountCents: 500000,
      group: "entry",
    })
    .returning();
  const [meta] = await db.insert(goals).values({ workspaceId: wsA.id, name: "Viagem A", targetCents: 1000000 }).returning();
  const [aporteMeta] = await db
    .insert(goalContributions)
    .values({ goalId: meta.id, date: `${MES}-15`, amountCents: 20000 })
    .returning();
  const [reserva] = await db.insert(reserves).values({ workspaceId: wsA.id, name: "Reserva A" }).returning();
  const [aporteReserva] = await db
    .insert(reserveContributions)
    .values({ reserveId: reserva.id, date: `${MES}-16`, amountCents: 30000 })
    .returning();
  const [investimento] = await db.insert(investments).values({ workspaceId: wsA.id, name: "Tesouro A" }).returning();
  const [aporteInvestimento] = await db
    .insert(investmentContributions)
    .values({ investmentId: investimento.id, date: `${MES}-17`, amountCents: 40000 })
    .returning();

  return {
    wsA,
    wsB,
    gruposA,
    gruposB,
    usuarioA,
    usuarioA2,
    usuarioB,
    dadosA: {
      categoria,
      metodo,
      recorrencia,
      saida,
      entrada,
      meta,
      aporteMeta,
      reserva,
      aporteReserva,
      investimento,
      aporteInvestimento,
    },
  };
}

export type Cenario = Awaited<ReturnType<typeof montarCenario>>;

/** Agente supertest com sessao (cookie) do usuario. */
export async function entrar(email: string) {
  const agente = request.agent(app);
  const res = await agente.post("/api/auth/login").send({ email, senha: SENHA });
  if (res.status !== 200) {
    throw new Error(`Login de ${email} falhou no cenario: ${res.status} ${JSON.stringify(res.body)}`);
  }
  return agente;
}

export function ids(lista: unknown): number[] {
  if (!Array.isArray(lista)) return [];
  return lista.map((item: any) => item?.id).filter((id: unknown): id is number => typeof id === "number");
}

export { app, db };
