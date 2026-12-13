import { db, pool } from "./db";
import { categories, paymentMethods, transactions, workspaces } from "@shared/schema";
import { criarGruposIniciais } from "./storage";

async function seed() {
  console.log("Iniciando seed do banco de dados...");

  try {
    const existingCategories = await db.select().from(categories);
    if (existingCategories.length > 0) {
      console.log("Banco ja possui dados. Pulando seed.");
      await pool.end();
      process.exit(0);
    }
  } catch (err) {
    console.error("Erro ao verificar dados existentes:", err);
    await pool.end();
    process.exit(1);
  }

  await db.transaction(async (tx) => {
  // Seed sempre num banco sem dados financeiros: usa o workspace existente ou cria "Família".
  let [workspace] = await tx.select().from(workspaces).orderBy(workspaces.id).limit(1);
  if (!workspace) {
    [workspace] = await tx.insert(workspaces).values({ name: "Família" }).returning();
    console.log(`Criado workspace ${workspace.name}`);
  }
  const workspaceId = workspace.id;
  // Grupos de acesso iniciais (Administrador, Membro, Leitor), DEV-443.
  await criarGruposIniciais(tx, workspaceId);

  const createdCategories = await tx.insert(categories).values([
    { workspaceId, name: "Salário", kind: "income", monthlyBudgetCents: null },
    { workspaceId, name: "Freelance", kind: "income", monthlyBudgetCents: null },
    { workspaceId, name: "Moradia", kind: "expense", monthlyBudgetCents: 200000 },
    { workspaceId, name: "Alimentação", kind: "expense", monthlyBudgetCents: 150000 },
    { workspaceId, name: "Transporte", kind: "expense", monthlyBudgetCents: 80000 },
    { workspaceId, name: "Saúde", kind: "expense", monthlyBudgetCents: 50000 },
    { workspaceId, name: "Educação", kind: "expense", monthlyBudgetCents: 40000 },
    { workspaceId, name: "Lazer", kind: "expense", monthlyBudgetCents: 60000 },
    { workspaceId, name: "Vestuário", kind: "expense", monthlyBudgetCents: 30000 },
    { workspaceId, name: "Outros", kind: "expense", monthlyBudgetCents: 20000 },
  ]).returning();
  console.log(`Criadas ${createdCategories.length} categorias`);

  const createdMethods = await tx.insert(paymentMethods).values([
    { workspaceId, name: "Dinheiro", type: "cash", isCard: false, closingDay: null, dueDay: null },
    { workspaceId, name: "Pix", type: "transfer", isCard: false, closingDay: null, dueDay: null },
    { workspaceId, name: "Cartão Débito", type: "debit", isCard: false, closingDay: null, dueDay: null },
    { workspaceId, name: "Cartão Crédito Nubank", type: "credit_card", isCard: true, closingDay: 15, dueDay: 22 },
    { workspaceId, name: "Cartão Crédito Itaú", type: "credit_card", isCard: true, closingDay: 10, dueDay: 17 },
  ]).returning();
  console.log(`Criados ${createdMethods.length} métodos de pagamento`);

  const catMap: Record<string, number> = {};
  for (const c of createdCategories) {
    catMap[c.name] = c.id;
  }

  const methodMap: Record<string, number> = {};
  for (const m of createdMethods) {
    methodMap[m.name] = m.id;
  }

  const now = new Date();
  const currentMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  const lastMonth = now.getMonth() === 0
    ? `${now.getFullYear() - 1}-12`
    : `${now.getFullYear()}-${String(now.getMonth()).padStart(2, "0")}`;

  const createdTransactions = await tx.insert(transactions).values([
    { workspaceId, description: "Salário mensal", amountCents: 800000, type: "entry", group: "entry", date: `${currentMonth}-05`, categoryId: catMap["Salário"], paymentMethodId: methodMap["Pix"] },
    { workspaceId, description: "Projeto freelance", amountCents: 150000, type: "entry", group: "entry", date: `${currentMonth}-10`, categoryId: catMap["Freelance"], paymentMethodId: methodMap["Pix"] },
    { workspaceId, description: "Aluguel", amountCents: 180000, type: "exit", group: "fixed", date: `${currentMonth}-01`, categoryId: catMap["Moradia"], paymentMethodId: methodMap["Pix"] },
    { workspaceId, description: "Condomínio", amountCents: 45000, type: "exit", group: "fixed", date: `${currentMonth}-05`, categoryId: catMap["Moradia"], paymentMethodId: methodMap["Pix"] },
    { workspaceId, description: "Energia elétrica", amountCents: 18000, type: "exit", group: "variable", date: `${currentMonth}-08`, categoryId: catMap["Moradia"], paymentMethodId: methodMap["Pix"] },
    { workspaceId, description: "Internet", amountCents: 12000, type: "exit", group: "fixed", date: `${currentMonth}-10`, categoryId: catMap["Moradia"], paymentMethodId: methodMap["Cartão Débito"] },
    { workspaceId, description: "Supermercado", amountCents: 85000, type: "exit", group: "variable", date: `${currentMonth}-07`, categoryId: catMap["Alimentação"], paymentMethodId: methodMap["Cartão Crédito Nubank"] },
    { workspaceId, description: "Restaurante", amountCents: 12000, type: "exit", group: "variable", date: `${currentMonth}-12`, categoryId: catMap["Alimentação"], paymentMethodId: methodMap["Cartão Crédito Nubank"] },
    { workspaceId, description: "Uber", amountCents: 8500, type: "exit", group: "variable", date: `${currentMonth}-06`, categoryId: catMap["Transporte"], paymentMethodId: methodMap["Cartão Crédito Nubank"] },
    { workspaceId, description: "Gasolina", amountCents: 25000, type: "exit", group: "variable", date: `${currentMonth}-09`, categoryId: catMap["Transporte"], paymentMethodId: methodMap["Cartão Débito"] },
    { workspaceId, description: "Plano de saúde", amountCents: 35000, type: "exit", group: "fixed", date: `${currentMonth}-15`, categoryId: catMap["Saúde"], paymentMethodId: methodMap["Cartão Débito"] },
    { workspaceId, description: "Farmácia", amountCents: 8000, type: "exit", group: "variable", date: `${currentMonth}-11`, categoryId: catMap["Saúde"], paymentMethodId: methodMap["Dinheiro"] },
    { workspaceId, description: "Curso online", amountCents: 19900, type: "exit", group: "fixed", date: `${currentMonth}-01`, categoryId: catMap["Educação"], paymentMethodId: methodMap["Cartão Crédito Itaú"] },
    { workspaceId, description: "Cinema", amountCents: 6000, type: "exit", group: "variable", date: `${currentMonth}-14`, categoryId: catMap["Lazer"], paymentMethodId: methodMap["Cartão Crédito Nubank"] },
    { workspaceId, description: "Streaming", amountCents: 5500, type: "exit", group: "fixed", date: `${currentMonth}-02`, categoryId: catMap["Lazer"], paymentMethodId: methodMap["Cartão Crédito Nubank"] },
    { workspaceId, description: "Salário mês anterior", amountCents: 800000, type: "entry", group: "entry", date: `${lastMonth}-05`, categoryId: catMap["Salário"], paymentMethodId: methodMap["Pix"] },
    { workspaceId, description: "Aluguel mês anterior", amountCents: 180000, type: "exit", group: "fixed", date: `${lastMonth}-01`, categoryId: catMap["Moradia"], paymentMethodId: methodMap["Pix"] },
    { workspaceId, description: "Supermercado mês anterior", amountCents: 92000, type: "exit", group: "variable", date: `${lastMonth}-10`, categoryId: catMap["Alimentação"], paymentMethodId: methodMap["Cartão Crédito Nubank"] },
  ]).returning();
  console.log(`Criadas ${createdTransactions.length} transações`);
  });

  console.log("Seed concluido com sucesso!");
  await pool.end();
  process.exit(0);
}

seed().catch(async (err) => {
  console.error("Erro no seed:", err);
  await pool.end();
  process.exit(1);
});
