// Testes de isolamento entre workspaces (DEV-438).
//
// Regra (docs/canonicos/API_CONTRACT.md, "Autenticacao, escopo e permissoes"):
// toda rota financeira le e grava so no workspace do usuario; registro de outro
// workspace responde 404; referencia a categoria/metodo de outro workspace
// responde 400; workspaceId nunca e aceito no corpo.
//
// Cenario: A e A2 no workspace A (casal), B no workspace B. Os dados de A sao
// semeados direto no banco; B tenta listar, ler, editar e apagar pela API.
import fs from "node:fs";
import path from "node:path";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { eq, sql } from "drizzle-orm";
import type TestAgent from "supertest/lib/agent";
import {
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
} from "@shared/schema";
import { ANO, MES, MES_SEM_GERACAO, app, db, encerrarBanco, entrar, ids, montarCenario, type Cenario } from "./helpers/cenario";

let cenario: Cenario;
let agenteA: TestAgent;
let agenteA2: TestAgent;
let agenteB: TestAgent;

beforeEach(async () => {
  cenario = await montarCenario();
  agenteA = await entrar(cenario.usuarioA.email);
  agenteA2 = await entrar(cenario.usuarioA2.email);
  agenteB = await entrar(cenario.usuarioB.email);
});

afterAll(async () => {
  await encerrarBanco();
});

async function contar(tabela: any, condicao: any): Promise<number> {
  const [linha] = await db.select({ n: sql<number>`count(*)::int` }).from(tabela).where(condicao);
  return linha.n;
}

// Recursos com lista + PATCH + DELETE por id.
type Recurso = {
  nome: string;
  lista: string;
  item: (id: number) => string;
  idA: () => number;
  tabela: any;
  coluna: any;
  campoNome: string;
  nomeOriginal: () => string;
  patch: Record<string, unknown>;
};

const recursos: Recurso[] = [
  {
    nome: "categorias",
    lista: "/api/categories",
    item: (id) => `/api/categories/${id}`,
    idA: () => cenario.dadosA.categoria.id,
    tabela: categories,
    coluna: categories.id,
    campoNome: "name",
    nomeOriginal: () => cenario.dadosA.categoria.name,
    patch: { name: "Invadido por B" },
  },
  {
    nome: "métodos de pagamento",
    lista: "/api/payment-methods",
    item: (id) => `/api/payment-methods/${id}`,
    idA: () => cenario.dadosA.metodo.id,
    tabela: paymentMethods,
    coluna: paymentMethods.id,
    campoNome: "name",
    nomeOriginal: () => cenario.dadosA.metodo.name,
    patch: { name: "Invadido por B" },
  },
  {
    nome: "lançamentos",
    lista: "/api/transactions",
    item: (id) => `/api/transactions/${id}`,
    idA: () => cenario.dadosA.saida.id,
    tabela: transactions,
    coluna: transactions.id,
    campoNome: "description",
    nomeOriginal: () => cenario.dadosA.saida.description,
    patch: { description: "Invadido por B" },
  },
  {
    nome: "recorrências",
    lista: "/api/recurrences",
    item: (id) => `/api/recurrences/${id}`,
    idA: () => cenario.dadosA.recorrencia.id,
    tabela: recurrences,
    coluna: recurrences.id,
    campoNome: "description",
    nomeOriginal: () => cenario.dadosA.recorrencia.description,
    patch: { description: "Invadido por B" },
  },
  {
    nome: "metas",
    lista: "/api/goals",
    item: (id) => `/api/goals/${id}`,
    idA: () => cenario.dadosA.meta.id,
    tabela: goals,
    coluna: goals.id,
    campoNome: "name",
    nomeOriginal: () => cenario.dadosA.meta.name,
    patch: { name: "Invadido por B" },
  },
  {
    nome: "investimentos",
    lista: "/api/investments",
    item: (id) => `/api/investments/${id}`,
    idA: () => cenario.dadosA.investimento.id,
    tabela: investments,
    coluna: investments.id,
    campoNome: "name",
    nomeOriginal: () => cenario.dadosA.investimento.name,
    patch: { name: "Invadido por B" },
  },
  {
    nome: "reserva",
    lista: "/api/reserve",
    item: (id) => `/api/reserve/${id}`,
    idA: () => cenario.dadosA.reserva.id,
    tabela: reserves,
    coluna: reserves.id,
    campoNome: "name",
    nomeOriginal: () => cenario.dadosA.reserva.name,
    patch: { name: "Invadido por B" },
  },
];

describe.each(recursos)("$nome: usuário de outro workspace", (r) => {
  it("o casal (A2, mesmo workspace) enxerga o dado de A", async () => {
    const res = await agenteA2.get(r.lista);
    expect(res.status).toBe(200);
    const lista = Array.isArray(res.body) ? res.body : [res.body];
    expect(ids(lista)).toContain(r.idA());
  });

  it("B não lista o dado de A", async () => {
    const res = await agenteB.get(r.lista);
    if (r.lista === "/api/reserve") {
      // B nao tem reserva: 404, e nunca a reserva de A.
      expect(res.status).toBe(404);
      expect(res.body?.id).toBeUndefined();
      return;
    }
    expect(res.status).toBe(200);
    expect(ids(res.body)).not.toContain(r.idA());
  });

  it("B não edita o dado de A (404 e banco intacto)", async () => {
    const res = await agenteB.patch(r.item(r.idA())).send(r.patch);
    expect(res.status).toBe(404);
    const [linha] = await db.select().from(r.tabela).where(eq(r.coluna, r.idA()));
    expect((linha as any)[r.campoNome]).toBe(r.nomeOriginal());
  });

  it("B não apaga o dado de A (404 e linha continua no banco)", async () => {
    const res = await agenteB.delete(r.item(r.idA()));
    expect(res.status).toBe(404);
    expect(await contar(r.tabela, eq(r.coluna, r.idA()))).toBe(1);
  });
});

describe("lançamentos: filtros e visões por mês", () => {
  it("B não vê lançamentos de A filtrando por mês, categoria, método, tipo ou grupo", async () => {
    const { categoria, metodo, saida, entrada } = cenario.dadosA;
    const consultas = [
      `/api/transactions?month=${MES}`,
      `/api/transactions?categoryId=${categoria.id}`,
      `/api/transactions?methodId=${metodo.id}`,
      `/api/transactions?type=exit`,
      `/api/transactions?group=fixed`,
      `/api/months/${MES}/transactions`,
    ];
    for (const url of consultas) {
      const res = await agenteB.get(url);
      expect(res.status, url).toBe(200);
      expect(ids(res.body), url).not.toContain(saida.id);
      expect(ids(res.body), url).not.toContain(entrada.id);
    }
  });

  it("resumo do mês de B não soma valores de A", async () => {
    const res = await agenteB.get(`/api/months/${MES}/summary`);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      month: MES,
      entriesCents: 0,
      exitsCents: 0,
      paidExitsCents: 0,
      balanceCents: 0,
      realBalanceCents: 0,
    });
  });

  it("gasto por categoria de B não traz categorias de A", async () => {
    const res = await agenteB.get(`/api/months/${MES}/categories`);
    expect(res.status).toBe(200);
    const categoriasVistas = (res.body as any[]).map((c) => c.categoryId);
    expect(categoriasVistas).not.toContain(cenario.dadosA.categoria.id);
  });

  it("Panorama Anual de B não soma valores de A", async () => {
    const res = await agenteB.get(`/api/years/${ANO}/summary`);
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(12);
    for (const mes of res.body as any[]) {
      expect(mes, mes.month).toMatchObject({ entriesCents: 0, exitsCents: 0, balanceCents: 0 });
    }
  });

  it("controle: A vê os próprios valores no resumo do mês", async () => {
    const res = await agenteA.get(`/api/months/${MES}/summary`);
    expect(res.status).toBe(200);
    expect(res.body.entriesCents).toBe(cenario.dadosA.entrada.amountCents);
    expect(res.body.exitsCents).toBe(cenario.dadosA.saida.amountCents);
  });
});

describe("recorrências: geração de lançamentos", () => {
  it("B gerar o mês não cria lançamentos a partir da recorrência de A", async () => {
    const idRec = cenario.dadosA.recorrencia.id;
    const antes = await contar(transactions, eq(transactions.recurrenceId, idRec));

    const res = await agenteB.post(`/api/recurrences/generate?month=${MES_SEM_GERACAO}`);
    expect(res.status).toBe(200);
    expect((res.body as any[]).map((t) => t.recurrenceId)).not.toContain(idRec);
    expect(await contar(transactions, eq(transactions.recurrenceId, idRec))).toBe(antes);
  });
});

describe("metas: aportes", () => {
  it("B não lê os aportes da meta de A (404 ou lista vazia)", async () => {
    const res = await agenteB.get(`/api/goals/${cenario.dadosA.meta.id}/contributions`);
    expect([200, 404]).toContain(res.status);
    if (res.status === 200) expect(res.body).toEqual([]);
  });

  it("B não aporta na meta de A (404 e nenhum aporte novo)", async () => {
    const idMeta = cenario.dadosA.meta.id;
    const antes = await contar(goalContributions, eq(goalContributions.goalId, idMeta));
    const res = await agenteB
      .post(`/api/goals/${idMeta}/contributions`)
      .send({ date: `${MES}-20`, amountCents: 999 });
    expect(res.status).toBe(404);
    expect(await contar(goalContributions, eq(goalContributions.goalId, idMeta))).toBe(antes);
  });

  it("B não apaga aporte da meta de A (404 e linha continua no banco)", async () => {
    const idAporte = cenario.dadosA.aporteMeta.id;
    const res = await agenteB.delete(`/api/goal-contributions/${idAporte}`);
    expect(res.status).toBe(404);
    expect(await contar(goalContributions, eq(goalContributions.id, idAporte))).toBe(1);
  });

  it("B não vê o progresso da meta de A", async () => {
    const res = await agenteB.get("/api/goals");
    expect(res.status).toBe(200);
    expect((res.body as any[]).some((g) => g.currentCents === cenario.dadosA.aporteMeta.amountCents)).toBe(false);
  });
});

describe("investimentos: aportes", () => {
  it("B não lê os aportes do investimento de A (404 ou lista vazia)", async () => {
    const res = await agenteB.get(`/api/investments/${cenario.dadosA.investimento.id}/contributions`);
    expect([200, 404]).toContain(res.status);
    if (res.status === 200) expect(res.body).toEqual([]);
  });

  it("B não aporta no investimento de A (404 e nenhum aporte novo)", async () => {
    const idInv = cenario.dadosA.investimento.id;
    const antes = await contar(investmentContributions, eq(investmentContributions.investmentId, idInv));
    const res = await agenteB
      .post(`/api/investments/${idInv}/contributions`)
      .send({ date: `${MES}-20`, amountCents: 999 });
    expect(res.status).toBe(404);
    expect(await contar(investmentContributions, eq(investmentContributions.investmentId, idInv))).toBe(antes);
  });

  it("B não apaga aporte do investimento de A (404 e linha continua no banco)", async () => {
    const idAporte = cenario.dadosA.aporteInvestimento.id;
    const res = await agenteB.delete(`/api/investment-contributions/${idAporte}`);
    expect(res.status).toBe(404);
    expect(await contar(investmentContributions, eq(investmentContributions.id, idAporte))).toBe(1);
  });
});

describe("reserva: aportes", () => {
  it("B não lista os aportes da reserva de A", async () => {
    const res = await agenteB.get("/api/reserve/contributions");
    expect(res.status).toBe(200);
    expect(ids(res.body)).not.toContain(cenario.dadosA.aporteReserva.id);
  });

  it("aporte de B não cai na reserva de A", async () => {
    const idReserva = cenario.dadosA.reserva.id;
    const antes = await contar(reserveContributions, eq(reserveContributions.reserveId, idReserva));
    const res = await agenteB.post("/api/reserve/contributions").send({ date: `${MES}-20`, amountCents: 777 });
    expect(res.status).toBe(200);
    expect(res.body.reserveId).not.toBe(idReserva);
    expect(await contar(reserveContributions, eq(reserveContributions.reserveId, idReserva))).toBe(antes);
  });

  it("B não apaga aporte da reserva de A (404 e linha continua no banco)", async () => {
    const idAporte = cenario.dadosA.aporteReserva.id;
    const res = await agenteB.delete(`/api/reserve-contributions/${idAporte}`);
    expect(res.status).toBe(404);
    expect(await contar(reserveContributions, eq(reserveContributions.id, idAporte))).toBe(1);
  });
});

describe("referências cruzadas: B não usa categoria, método ou recorrência de A", () => {
  it("lançamento de B com categoria de A responde 400", async () => {
    const res = await agenteB.post("/api/transactions").send({
      date: `${MES}-21`,
      description: "Compra B",
      type: "exit",
      amountCents: 100,
      group: "fixed",
      categoryId: cenario.dadosA.categoria.id,
    });
    expect(res.status).toBe(400);
  });

  it("lançamento de B com método de A responde 400", async () => {
    const res = await agenteB.post("/api/transactions").send({
      date: `${MES}-21`,
      description: "Compra B",
      type: "exit",
      amountCents: 100,
      group: "fixed",
      paymentMethodId: cenario.dadosA.metodo.id,
    });
    expect(res.status).toBe(400);
  });

  it("lançamento de B com recorrência de A responde 400", async () => {
    const res = await agenteB.post("/api/transactions").send({
      date: `${MES}-21`,
      description: "Compra B",
      type: "exit",
      amountCents: 100,
      group: "fixed",
      recurrenceId: cenario.dadosA.recorrencia.id,
    });
    expect(res.status).toBe(400);
  });

  it("recorrência de B com categoria de A responde 400", async () => {
    const res = await agenteB.post("/api/recurrences").send({
      description: "Conta B",
      type: "exit",
      group: "fixed",
      amountCents: 100,
      startDate: "2026-01-01",
      dayOfMonth: 10,
      status: "active",
      categoryId: cenario.dadosA.categoria.id,
    });
    expect(res.status).toBe(400);
  });

  it("B não move o próprio lançamento para a categoria de A (400)", async () => {
    // Lancamento de B gravado direto no banco, para nao depender da criacao via API.
    const [proprio] = await db
      .insert(transactions)
      .values({
        workspaceId: cenario.wsB.id,
        date: `${MES}-22`,
        description: "Lançamento B",
        type: "exit",
        amountCents: 100,
        group: "fixed",
      })
      .returning();
    const res = await agenteB.patch(`/api/transactions/${proprio.id}`).send({ categoryId: cenario.dadosA.categoria.id });
    expect(res.status).toBe(400);
    const [linha] = await db.select().from(transactions).where(eq(transactions.id, proprio.id));
    expect(linha.categoryId).toBeNull();
  });
});

describe("criação via API grava no workspace de quem cria", () => {
  // workspaceId no corpo e ignorado (contrato); o registro vai para o workspace de A
  // e B nao o enxerga.
  const criacoes: { nome: string; rota: string; corpo: () => Record<string, unknown>; tabela: any; coluna: any; lista: string }[] = [
    {
      nome: "categoria",
      rota: "/api/categories",
      corpo: () => ({ name: "Farmácia A", kind: "expense" }),
      tabela: categories,
      coluna: categories,
      lista: "/api/categories",
    },
    {
      nome: "método de pagamento",
      rota: "/api/payment-methods",
      corpo: () => ({ name: "Pix A", type: "pix", isCard: false, paidInMonth: true }),
      tabela: paymentMethods,
      coluna: paymentMethods,
      lista: "/api/payment-methods",
    },
    {
      nome: "lançamento",
      rota: "/api/transactions",
      corpo: () => ({
        date: `${MES}-23`,
        description: "Padaria A",
        type: "exit",
        amountCents: 900,
        group: "fixed",
        categoryId: cenario.dadosA.categoria.id,
      }),
      tabela: transactions,
      coluna: transactions,
      lista: "/api/transactions",
    },
    {
      nome: "recorrência",
      rota: "/api/recurrences",
      corpo: () => ({
        description: "Internet A",
        type: "exit",
        group: "fixed",
        amountCents: 9990,
        startDate: "2026-01-01",
        endDate: "2026-02-28",
        dayOfMonth: 15,
        status: "active",
      }),
      tabela: recurrences,
      coluna: recurrences,
      lista: "/api/recurrences",
    },
    {
      nome: "meta",
      rota: "/api/goals",
      corpo: () => ({ name: "Carro A", targetCents: 5000000 }),
      tabela: goals,
      coluna: goals,
      lista: "/api/goals",
    },
    {
      nome: "investimento",
      rota: "/api/investments",
      corpo: () => ({ name: "CDB A" }),
      tabela: investments,
      coluna: investments,
      lista: "/api/investments",
    },
  ];

  it.each(criacoes)("$nome criado por A fica no workspace A, mesmo com workspaceId de B no corpo", async (c) => {
    const res = await agenteA.post(c.rota).send({ ...c.corpo(), workspaceId: cenario.wsB.id });
    expect(res.status).toBe(200);
    const [linha] = await db.select().from(c.tabela).where(eq(c.coluna.id, res.body.id));
    expect((linha as any).workspaceId).toBe(cenario.wsA.id);

    const listaB = await agenteB.get(c.lista);
    expect(listaB.status).toBe(200);
    expect(ids(listaB.body)).not.toContain(res.body.id);

    const listaA2 = await agenteA2.get(c.lista);
    expect(ids(listaA2.body)).toContain(res.body.id);
  });

  it("filtro por workspaceId na query é ignorado", async () => {
    const res = await agenteB.get(`/api/categories?workspaceId=${cenario.wsA.id}`);
    expect(res.status).toBe(200);
    expect(ids(res.body)).not.toContain(cenario.dadosA.categoria.id);
  });
});

// Toda rota financeira de server/routes.ts precisa estar coberta acima. Rota nova
// sem teste de isolamento faz este teste falhar (aceite da DEV-438).
const ROTAS_COBERTAS = new Set([
  "GET /categories",
  "POST /categories",
  "PATCH /categories/:id",
  "DELETE /categories/:id",
  "GET /payment-methods",
  "POST /payment-methods",
  "PATCH /payment-methods/:id",
  "DELETE /payment-methods/:id",
  "GET /transactions",
  "POST /transactions",
  "PATCH /transactions/:id",
  "DELETE /transactions/:id",
  "GET /recurrences",
  "POST /recurrences",
  "PATCH /recurrences/:id",
  "DELETE /recurrences/:id",
  "POST /recurrences/generate",
  "GET /months/:month/summary",
  "GET /months/:month/categories",
  "GET /months/:month/transactions",
  "GET /years/:year/summary",
  "GET /goals",
  "POST /goals",
  "PATCH /goals/:id",
  "DELETE /goals/:id",
  "GET /goals/:id/contributions",
  "POST /goals/:id/contributions",
  "DELETE /goal-contributions/:id",
  "GET /reserve",
  "PATCH /reserve/:id",
  "DELETE /reserve/:id",
  "GET /reserve/contributions",
  "POST /reserve/contributions",
  "DELETE /reserve-contributions/:id",
  "GET /investments",
  "POST /investments",
  "PATCH /investments/:id",
  "DELETE /investments/:id",
  "GET /investments/:id/contributions",
  "POST /investments/:id/contributions",
  "DELETE /investment-contributions/:id",
]);

// POST /reserve cria a reserva do proprio workspace: nao ha dado de outro
// workspace para vazar alem do que "GET /reserve" e "aporte de B" ja cobrem.
const ROTAS_SEM_TESTE_PROPRIO = new Set(["POST /reserve"]);

describe("cobertura das rotas financeiras", () => {
  it("toda rota financeira de server/routes.ts tem teste de isolamento", () => {
    const fonte = fs.readFileSync(path.resolve(__dirname, "../server/routes.ts"), "utf8");
    const encontradas = [...fonte.matchAll(/router\.(get|post|patch|put|delete)\(\s*"([^"]+)"/g)]
      .map(([, metodo, rota]) => `${metodo.toUpperCase()} ${rota}`)
      .filter((r) => !/ \/(auth|admin)(\/|$)/.test(r));

    expect(encontradas.length).toBeGreaterThan(30);
    const semTeste = encontradas.filter((r) => !ROTAS_COBERTAS.has(r) && !ROTAS_SEM_TESTE_PROPRIO.has(r));
    expect(semTeste, "rotas financeiras sem teste de isolamento").toEqual([]);
  });

  it("sem sessão, toda rota financeira de leitura responde 401", async () => {
    const leituras = [...ROTAS_COBERTAS]
      .filter((r) => r.startsWith("GET "))
      .map((r) =>
        r
          .slice(4)
          .replace(":month", MES)
          .replace(":year", ANO)
          .replace(":id", String(cenario.dadosA.meta.id)),
      );
    for (const rota of leituras) {
      const res = await request(app).get(`/api${rota}`);
      expect(res.status, rota).toBe(401);
    }
  });
});
