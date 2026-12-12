// Usuario bloqueado perde acesso na hora (DEV-438).
//
// Regra (docs/canonicos/API_CONTRACT.md): usuario com status = blocked recebe
// 403 em qualquer rota protegida e no login, com
// { error: "Acesso bloqueado. Fale com o administrador." }.
//
// O bloqueio e gravado direto no banco (users.status), porque a rota de bloqueio
// do admin vem na DEV-445. O que se testa aqui e o efeito: a sessao ja aberta do
// usuario deixa de valer na requisicao seguinte, sem esperar expirar.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { eq } from "drizzle-orm";
import type TestAgent from "supertest/lib/agent";
import { users } from "@shared/schema";
import { MES, SENHA, app, db, encerrarBanco, entrar, montarCenario, type Cenario } from "./helpers/cenario";

const MENSAGEM_BLOQUEIO = "Acesso bloqueado. Fale com o administrador.";

let cenario: Cenario;
let agenteA: TestAgent;
let agenteA2: TestAgent;

async function bloquear(userId: number) {
  await db.update(users).set({ status: "blocked" }).where(eq(users.id, userId));
}

beforeEach(async () => {
  cenario = await montarCenario();
  agenteA = await entrar(cenario.usuarioA.email);
  agenteA2 = await entrar(cenario.usuarioA2.email);
});

afterAll(async () => {
  await encerrarBanco();
});

describe("usuário bloqueado", () => {
  it("controle: antes do bloqueio, A acessa normalmente", async () => {
    const res = await agenteA.get("/api/categories");
    expect(res.status).toBe(200);
  });

  it("sessão já aberta perde acesso às rotas financeiras na requisição seguinte (403)", async () => {
    await bloquear(cenario.usuarioA.id);

    const chamadas: [string, () => Promise<request.Response>][] = [
      ["GET /categories", () => agenteA.get("/api/categories")],
      ["GET /transactions", () => agenteA.get(`/api/transactions?month=${MES}`)],
      ["GET /months/:month/summary", () => agenteA.get(`/api/months/${MES}/summary`)],
      ["GET /goals", () => agenteA.get("/api/goals")],
      ["GET /reserve", () => agenteA.get("/api/reserve")],
      ["GET /investments", () => agenteA.get("/api/investments")],
      [
        "POST /transactions",
        () =>
          agenteA
            .post("/api/transactions")
            .send({ date: `${MES}-25`, description: "Depois do bloqueio", type: "exit", amountCents: 100, group: "fixed" }),
      ],
      ["PATCH /categories/:id", () => agenteA.patch(`/api/categories/${cenario.dadosA.categoria.id}`).send({ name: "Depois do bloqueio" })],
      ["DELETE /goals/:id", () => agenteA.delete(`/api/goals/${cenario.dadosA.meta.id}`)],
    ];

    for (const [rota, chamar] of chamadas) {
      const res = await chamar();
      expect(res.status, rota).toBe(403);
      expect(res.body?.error, rota).toBe(MENSAGEM_BLOQUEIO);
    }
  });

  it("nada é gravado por quem está bloqueado", async () => {
    await bloquear(cenario.usuarioA.id);
    await agenteA.patch(`/api/categories/${cenario.dadosA.categoria.id}`).send({ name: "Depois do bloqueio" });

    const res = await agenteA2.get("/api/categories");
    const categoria = (res.body as any[]).find((c) => c.id === cenario.dadosA.categoria.id);
    expect(categoria?.name).toBe(cenario.dadosA.categoria.name);
  });

  it("/auth/me de quem está bloqueado responde 403", async () => {
    await bloquear(cenario.usuarioA.id);
    const res = await agenteA.get("/api/auth/me");
    expect(res.status).toBe(403);
  });

  it("login de usuário bloqueado responde 403 com mensagem clara", async () => {
    await bloquear(cenario.usuarioA.id);
    const res = await request(app).post("/api/auth/login").send({ email: cenario.usuarioA.email, senha: SENHA });
    expect(res.status).toBe(403);
    expect(res.body?.error).toBe(MENSAGEM_BLOQUEIO);
  });

  it("controle: bloquear A não afeta A2, do mesmo workspace", async () => {
    await bloquear(cenario.usuarioA.id);
    const res = await agenteA2.get("/api/categories");
    expect(res.status).toBe(200);
  });

  it("desbloqueado, A volta a entrar", async () => {
    await bloquear(cenario.usuarioA.id);
    await db.update(users).set({ status: "active" }).where(eq(users.id, cenario.usuarioA.id));
    const agente = await entrar(cenario.usuarioA.email);
    const res = await agente.get("/api/categories");
    expect(res.status).toBe(200);
  });
});
