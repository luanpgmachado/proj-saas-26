// Grupos de acesso e permissoes (DEV-443). Contrato: docs/canonicos/API_CONTRACT.md,
// secoes "Entidades de acesso", "Autenticacao, escopo e permissoes" e "Acessos".
//
// - Permissao vem dos grupos do usuario no workspace; o backend confere em toda rota.
// - Grupos iniciais por workspace: Administrador (tudo), Membro (financeiro), Leitor (so ler).
// - Grupos sao do workspace: outro workspace nao ve, nao edita e nao usa.
// - Convite leva grupo (ou workspace novo, so admin da plataforma).
// - Nenhum e-mail real: server/email.ts e substituido por funcoes falsas.
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import { eq } from "drizzle-orm";
import type TestAgent from "supertest/lib/agent";
import { auditLog, categories, users, workspaceMembers, workspaces } from "@shared/schema";
import {
  CATALOGO_PERMISSOES,
  GRUPO_ADMINISTRADOR,
  GRUPO_LEITOR,
  GRUPO_MEMBRO,
  GRUPOS_INICIAIS,
  RECURSOS_FINANCEIROS,
} from "@shared/permissoes";
import routes from "../server/routes";
import {
  ANO,
  MES,
  SENHA,
  app,
  criarUsuario,
  db,
  encerrarBanco,
  entrar,
  montarCenario,
  type Cenario,
} from "./helpers/cenario";

const email = vi.hoisted(() => ({
  sendInviteEmail: vi.fn(async (_email: string, _token: string) => {}),
  sendResetPasswordEmail: vi.fn(async (_email: string, _token: string) => {}),
}));
vi.mock("../server/email", () => email);

const SEM_PERMISSAO = "Você não tem permissão para esta ação.";

let cenario: Cenario;
let admin: TestAgent; // usuario A: owner do workspace A, grupo Administrador, admin da plataforma
let membro: TestAgent; // usuario A2: grupo Membro

const permissoesDoGrupo = (nome: string) => GRUPOS_INICIAIS.find((g) => g.name === nome)!.permissions;

beforeEach(async () => {
  cenario = await montarCenario();
  await db.update(users).set({ isAdmin: true }).where(eq(users.id, cenario.usuarioA.id));
  admin = await entrar(cenario.usuarioA.email);
  membro = await entrar(cenario.usuarioA2.email);
  email.sendInviteEmail.mockReset().mockResolvedValue(undefined);
  email.sendResetPasswordEmail.mockReset().mockResolvedValue(undefined);
});

afterAll(async () => {
  await encerrarBanco();
});

async function usuarioNoGrupo(emailUsuario: string, groupId: number) {
  await criarUsuario(emailUsuario, emailUsuario, cenario.wsA.id, "member", [groupId]);
  return entrar(emailUsuario);
}

/** Token cru do ultimo convite enviado (capturado do e-mail falso). */
function ultimoTokenDeConvite(): string {
  const chamadas = email.sendInviteEmail.mock.calls;
  return chamadas[chamadas.length - 1][1];
}

describe("AuthUser", () => {
  it("traz o workspace e as permissões dos grupos", async () => {
    const meA = await admin.get("/api/auth/me");
    expect(meA.status).toBe(200);
    expect(meA.body).toMatchObject({ workspace: { id: cenario.wsA.id, name: "Casa A" } });
    expect([...meA.body.permissions].sort()).toEqual([...CATALOGO_PERMISSOES].sort());

    const meA2 = await membro.get("/api/auth/me");
    expect([...meA2.body.permissions].sort()).toEqual([...permissoesDoGrupo(GRUPO_MEMBRO)].sort());
    expect(meA2.body.permissions).not.toContain("access.manage");
  });

  it("vem também no login por token (PWA e app)", async () => {
    const res = await request(app)
      .post("/api/auth/mobile/login")
      .set("X-Forwarded-For", "10.43.0.1")
      .send({ email: cenario.usuarioA2.email, senha: SENHA });
    expect(res.status).toBe(200);
    expect(res.body.user).toMatchObject({ workspace: { id: cenario.wsA.id, name: "Casa A" } });
    expect(res.body.user.permissions).toContain("transactions.write");
  });

  it("usuário sem grupo não tem permissão nenhuma", async () => {
    await criarUsuario("semgrupo@teste.local", "Sem grupo", cenario.wsA.id, "member", []);
    const semGrupo = await entrar("semgrupo@teste.local");
    const me = await semGrupo.get("/api/auth/me");
    expect(me.body).toMatchObject({ workspace: { id: cenario.wsA.id }, permissions: [] });
    expect((await semGrupo.get("/api/categories")).status).toBe(403);
  });
});

describe("permissão por rota", () => {
  it("toda rota financeira e de Acessos exige uma permissão", () => {
    const pilha = (routes as unknown as { stack: any[] }).stack;
    const camadaAdmin = pilha.find(
      (c) => !c.route && c.regexp?.test("/admin/users") && !c.regexp?.test("/categories") && c.handle?.permissoesExigidas,
    );
    expect(camadaAdmin?.handle.permissoesExigidas).toEqual(["access.manage"]);

    const semPermissao: string[] = [];
    for (const camada of pilha) {
      if (!camada.route) continue;
      const caminho: string = camada.route.path;
      if (caminho.startsWith("/auth/") || caminho.startsWith("/admin/")) continue;
      const exigidas = camada.route.stack.flatMap((c: any) => c.handle?.permissoesExigidas ?? []);
      if (exigidas.length === 0) semPermissao.push(`${Object.keys(camada.route.methods).join(",")} ${caminho}`);
    }
    expect(semPermissao).toEqual([]);
  });

  it("Leitor lê tudo e não grava nada", async () => {
    const leitor = await usuarioNoGrupo("leitor@teste.local", cenario.gruposA[GRUPO_LEITOR]);
    const { dadosA } = cenario;

    for (const caminho of [
      "/api/categories",
      "/api/payment-methods",
      `/api/transactions?month=${MES}`,
      "/api/recurrences",
      `/api/months/${MES}/summary`,
      `/api/years/${ANO}/summary`,
      "/api/goals",
      `/api/goals/${dadosA.meta.id}/contributions`,
      "/api/reserve",
      "/api/investments",
    ]) {
      expect((await leitor.get(caminho)).status, caminho).toBe(200);
    }

    const gravacoes: Array<[string, string]> = [
      ["post", "/api/categories"],
      ["patch", `/api/categories/${dadosA.categoria.id}`],
      ["delete", `/api/categories/${dadosA.categoria.id}`],
      ["post", "/api/payment-methods"],
      ["post", "/api/transactions"],
      ["patch", `/api/transactions/${dadosA.saida.id}`],
      ["delete", `/api/transactions/${dadosA.saida.id}`],
      ["post", "/api/recurrences"],
      ["post", "/api/recurrences/generate"],
      ["post", "/api/goals"],
      ["post", `/api/goals/${dadosA.meta.id}/contributions`],
      ["delete", `/api/goal-contributions/${dadosA.aporteMeta.id}`],
      ["post", "/api/reserve/contributions"],
      ["delete", `/api/reserve-contributions/${dadosA.aporteReserva.id}`],
      ["post", "/api/investments"],
      ["delete", `/api/investment-contributions/${dadosA.aporteInvestimento.id}`],
    ];
    for (const [metodo, caminho] of gravacoes) {
      const res = await (leitor as any)[metodo](caminho).send({});
      expect(res.status, `${metodo} ${caminho}`).toBe(403);
      expect(res.body).toEqual({ error: SEM_PERMISSAO });
    }
    // Nada mudou no banco.
    expect(await db.select().from(categories)).toHaveLength(1);

    expect((await leitor.get("/api/admin/users")).status).toBe(403);
  });

  it("resumos do mês e do ano exigem transactions.read", async () => {
    const criado = await admin.post("/api/admin/groups").send({ name: "Só categorias", permissions: ["categories.read"] });
    expect(criado.status).toBe(200);
    const agente = await usuarioNoGrupo("cat@teste.local", criado.body.id);

    expect((await agente.get("/api/categories")).status).toBe(200);
    expect((await agente.get(`/api/months/${MES}/summary`)).status).toBe(403);
    expect((await agente.get(`/api/years/${ANO}/summary`)).status).toBe(403);
    expect((await agente.get("/api/goals")).status).toBe(403);
  });

  it("mudança nas permissões do grupo vale na próxima requisição", async () => {
    expect((await membro.get(`/api/transactions?month=${MES}`)).status).toBe(200);
    const semTransacoes = permissoesDoGrupo(GRUPO_MEMBRO).filter((p) => !p.startsWith("transactions."));
    const res = await admin
      .patch(`/api/admin/groups/${cenario.gruposA[GRUPO_MEMBRO]}`)
      .send({ permissions: semTransacoes });
    expect(res.status).toBe(200);
    expect((await membro.get(`/api/transactions?month=${MES}`)).status).toBe(403);
  });
});

describe("grupos", () => {
  it("lista o catálogo e os grupos iniciais com contagem de membros", async () => {
    const catalogo = await admin.get("/api/admin/permissions");
    expect(catalogo.body).toEqual([...CATALOGO_PERMISSOES]);
    expect(catalogo.body).toHaveLength(RECURSOS_FINANCEIROS.length * 2 + 1);

    const grupos = await admin.get("/api/admin/groups");
    expect(grupos.status).toBe(200);
    expect(grupos.body.map((g: any) => [g.name, g.isSystem, g.memberCount])).toEqual([
      [GRUPO_ADMINISTRADOR, true, 1],
      [GRUPO_MEMBRO, true, 1],
      [GRUPO_LEITOR, true, 0],
    ]);
    expect(grupos.body[2].permissions.every((p: string) => p.endsWith(".read"))).toBe(true);
  });

  it("cria grupo: editar inclui ler, nome repetido e permissão fora do catálogo dão 400", async () => {
    const res = await admin
      .post("/api/admin/groups")
      .send({ name: "Mercado", permissions: ["transactions.write", "categories.read"] });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ name: "Mercado", isSystem: false, memberCount: 0 });
    expect(res.body.permissions).toEqual(["categories.read", "transactions.read", "transactions.write"]);

    expect((await admin.post("/api/admin/groups").send({ name: "Mercado", permissions: [] })).status).toBe(400);
    expect((await admin.post("/api/admin/groups").send({ name: "Outro", permissions: ["tudo.write"] })).status).toBe(400);
    expect((await admin.post("/api/admin/groups").send({ name: " ", permissions: [] })).status).toBe(400);

    const linhas = await db.select().from(auditLog).orderBy(auditLog.id);
    expect(linhas.map((l) => l.action)).toEqual(["group.created"]);
    expect(linhas[0]).toMatchObject({ workspaceId: cenario.wsA.id, targetType: "group", targetId: String(res.body.id) });
  });

  it("protege os grupos padrão", async () => {
    const { gruposA } = cenario;
    expect((await admin.patch(`/api/admin/groups/${gruposA[GRUPO_MEMBRO]}`).send({ name: "Família" })).status).toBe(400);
    expect(
      (await admin.patch(`/api/admin/groups/${gruposA[GRUPO_ADMINISTRADOR]}`).send({ permissions: ["categories.read"] }))
        .status,
    ).toBe(400);
    expect((await admin.delete(`/api/admin/groups/${gruposA[GRUPO_LEITOR]}`)).status).toBe(409);
    // Repetir o nome atual ou o catalogo inteiro nao e mudanca.
    expect(
      (await admin.patch(`/api/admin/groups/${gruposA[GRUPO_ADMINISTRADOR]}`).send({
        name: GRUPO_ADMINISTRADOR,
        permissions: [...CATALOGO_PERMISSOES],
      })).status,
    ).toBe(200);
    expect(await db.select().from(auditLog)).toHaveLength(0);
  });

  it("grupo com membros não é excluído; vazio é excluído e entra na trilha", async () => {
    const criado = await admin.post("/api/admin/groups").send({ name: "Temporário", permissions: [] });
    await usuarioNoGrupo("temp@teste.local", criado.body.id);
    expect((await admin.delete(`/api/admin/groups/${criado.body.id}`)).status).toBe(409);

    const [temp] = await db.select().from(users).where(eq(users.email, "temp@teste.local"));
    await admin.patch(`/api/admin/users/${temp.id}`).send({ groupIds: [cenario.gruposA[GRUPO_LEITOR]] });
    expect((await admin.delete(`/api/admin/groups/${criado.body.id}`)).status).toBe(200);
    const acoes = (await db.select().from(auditLog).orderBy(auditLog.id)).map((l) => l.action);
    expect(acoes).toEqual(["group.created", "user.updated", "group.deleted"]);
  });

  it("grupo de outro workspace responde 404 e não aparece na lista", async () => {
    const grupoB = cenario.gruposB[GRUPO_MEMBRO];
    expect((await admin.patch(`/api/admin/groups/${grupoB}`).send({ permissions: [] })).status).toBe(404);
    expect((await admin.delete(`/api/admin/groups/${grupoB}`)).status).toBe(404);
    expect((await admin.patch(`/api/admin/groups/abc`).send({})).status).toBe(404);

    const agenteB = await entrar(cenario.usuarioB.email);
    const gruposB = await agenteB.get("/api/admin/groups");
    expect(gruposB.body.map((g: any) => g.id).sort()).toEqual(Object.values(cenario.gruposB).sort());
  });

  it("sem access.manage não mexe em grupos", async () => {
    for (const res of [
      await membro.get("/api/admin/groups"),
      await membro.get("/api/admin/permissions"),
      await membro.post("/api/admin/groups").send({ name: "X", permissions: [] }),
      await membro.delete(`/api/admin/groups/${cenario.gruposA[GRUPO_LEITOR]}`),
    ]) {
      expect(res.status).toBe(403);
      expect(res.body).toEqual({ error: SEM_PERMISSAO });
    }
  });
});

describe("grupos do usuário", () => {
  it("AdminUser traz groupIds e o PATCH troca os grupos", async () => {
    const lista = await admin.get("/api/admin/users");
    const a2 = lista.body.find((u: any) => u.id === cenario.usuarioA2.id);
    expect(a2.groupIds).toEqual([cenario.gruposA[GRUPO_MEMBRO]]);

    const res = await admin.patch(`/api/admin/users/${cenario.usuarioA2.id}`).send({ groupIds: [cenario.gruposA[GRUPO_LEITOR]] });
    expect(res.status).toBe(200);
    expect(res.body.groupIds).toEqual([cenario.gruposA[GRUPO_LEITOR]]);
    expect((await membro.post("/api/categories").send({ name: "X", kind: "expense" })).status).toBe(403);

    const [linha] = await db.select().from(auditLog);
    expect(linha).toMatchObject({ action: "user.updated", metadata: { mudancas: { groupIds: { para: [cenario.gruposA[GRUPO_LEITOR]] } } } });
  });

  it("groupIds vazio ou de outro workspace responde 400", async () => {
    const alvo = `/api/admin/users/${cenario.usuarioA2.id}`;
    expect((await admin.patch(alvo).send({ groupIds: [] })).status).toBe(400);
    expect((await admin.patch(alvo).send({ groupIds: [cenario.gruposB[GRUPO_MEMBRO]] })).status).toBe(400);
    expect((await admin.patch(alvo).send({ groupIds: ["1"] })).status).toBe(400);
  });

  it("admin não tira a si mesmo do Administrador", async () => {
    const res = await admin
      .patch(`/api/admin/users/${cenario.usuarioA.id}`)
      .send({ groupIds: [cenario.gruposA[GRUPO_MEMBRO]] });
    expect(res.status).toBe(400);
  });

  it("workspace não fica sem membro no Administrador", async () => {
    const { gruposA } = cenario;
    // A sem isAdmin, para a regra do ultimo Administrador valer sozinha (a conta de admin da
    // plataforma tem protecao propria, testada mais abaixo).
    await db.update(users).set({ isAdmin: false }).where(eq(users.id, cenario.usuarioA.id));
    // A2 ganha um grupo proprio com access.manage e vira dono tambem; A segue o unico Administrador.
    const gestor = await admin.post("/api/admin/groups").send({ name: "Gestor", permissions: ["access.manage"] });
    await admin.patch(`/api/admin/users/${cenario.usuarioA2.id}`).send({ groupIds: [gestor.body.id], role: "owner" });

    const tirarA = await membro.patch(`/api/admin/users/${cenario.usuarioA.id}`).send({ groupIds: [gruposA[GRUPO_MEMBRO]] });
    expect(tirarA.status).toBe(400);
    expect((await membro.delete(`/api/admin/users/${cenario.usuarioA.id}`)).status).toBe(400);

    // Com A2 tambem no Administrador, A pode sair.
    await admin.patch(`/api/admin/users/${cenario.usuarioA2.id}`).send({ groupIds: [gruposA[GRUPO_ADMINISTRADOR]] });
    expect(
      (await membro.patch(`/api/admin/users/${cenario.usuarioA.id}`).send({ groupIds: [gruposA[GRUPO_MEMBRO]] })).status,
    ).toBe(200);
  });

  it("só o admin da plataforma muda isAdmin", async () => {
    await admin.patch(`/api/admin/users/${cenario.usuarioA2.id}`).send({ groupIds: [cenario.gruposA[GRUPO_ADMINISTRADOR]] });
    const res = await membro.patch(`/api/admin/users/${cenario.usuarioA.id}`).send({ isAdmin: false });
    expect(res.status).toBe(403);
    expect((await membro.patch(`/api/admin/users/${cenario.usuarioA2.id}`).send({ isAdmin: true })).status).toBe(403);
    const [a] = await db.select().from(users).where(eq(users.id, cenario.usuarioA.id));
    expect(a.isAdmin).toBe(true);
  });

  it("gestor local não muda email, não bloqueia e não exclui um admin da plataforma", async () => {
    await admin.patch(`/api/admin/users/${cenario.usuarioA2.id}`).send({ groupIds: [cenario.gruposA[GRUPO_ADMINISTRADOR]] });
    const alvo = `/api/admin/users/${cenario.usuarioA.id}`;

    const trocaEmail = await membro.patch(alvo).send({ email: "outro-endereco@example.com" });
    expect(trocaEmail.status).toBe(403);
    expect((await membro.post(`${alvo}/block`)).status).toBe(403);
    expect((await membro.delete(alvo)).status).toBe(403);

    const [a] = await db.select().from(users).where(eq(users.id, cenario.usuarioA.id));
    expect(a.email).toBe(cenario.usuarioA.email);
    expect(a.status).toBe("active");

    // O nome continua editável, e o admin da plataforma segue gerindo a conta de quem não é.
    expect((await membro.patch(alvo).send({ name: "Nome novo" })).status).toBe(200);
    expect(
      (await admin.patch(`/api/admin/users/${cenario.usuarioA2.id}`).send({ email: "a2-novo@example.com" })).status,
    ).toBe(200);
  });
});

describe("convite com grupo", () => {
  it("leva o grupo escolhido até a conta criada", async () => {
    const leitor = cenario.gruposA[GRUPO_LEITOR];
    const res = await admin.post("/api/admin/users/invite").send({ email: "leitora@teste.local", groupId: leitor });
    expect(res.status).toBe(200);

    const pendentes = await admin.get("/api/admin/invites");
    expect(pendentes.body).toEqual([expect.objectContaining({ email: "leitora@teste.local", groupId: leitor })]);

    const token = ultimoTokenDeConvite();
    const dados = await request(app).get(`/api/auth/invites/${token}`);
    expect(dados.body).toEqual({ email: "leitora@teste.local", workspaceName: "Casa A" });

    const agente = request.agent(app);
    const resgate = await agente.post(`/api/auth/invites/${token}/redeem`).send({ name: "Leitora", senha: "outra-senha-123" });
    expect(resgate.status).toBe(200);
    expect(resgate.body).toMatchObject({ workspace: { id: cenario.wsA.id, name: "Casa A" } });
    expect([...resgate.body.permissions].sort()).toEqual([...permissoesDoGrupo(GRUPO_LEITOR)].sort());
    expect((await agente.get("/api/categories")).status).toBe(200);
    expect((await agente.post("/api/categories").send({ name: "X", kind: "expense" })).status).toBe(403);
  });

  it("sem groupId entra no Membro; grupo de outro workspace dá 400", async () => {
    await admin.post("/api/admin/users/invite").send({ email: "novo@teste.local" });
    const pendentes = await admin.get("/api/admin/invites");
    expect(pendentes.body[0].groupId).toBe(cenario.gruposA[GRUPO_MEMBRO]);

    const res = await admin.post("/api/admin/users/invite").send({ email: "x@teste.local", groupId: cenario.gruposB[GRUPO_LEITOR] });
    expect(res.status).toBe(400);
  });

  it("grupo excluído depois do convite cai no Membro", async () => {
    const criado = await admin.post("/api/admin/groups").send({ name: "Efêmero", permissions: [] });
    await admin.post("/api/admin/users/invite").send({ email: "efemero@teste.local", groupId: criado.body.id });
    expect((await admin.delete(`/api/admin/groups/${criado.body.id}`)).status).toBe(200);

    const resgate = await request(app)
      .post(`/api/auth/invites/${ultimoTokenDeConvite()}/redeem`)
      .send({ name: "Efêmero", senha: "outra-senha-123" });
    expect(resgate.status).toBe(200);
    expect(resgate.body.permissions).toContain("transactions.write");
  });
});

describe("convite para workspace novo", () => {
  it("só o admin da plataforma convida para workspace novo", async () => {
    await admin.patch(`/api/admin/users/${cenario.usuarioA2.id}`).send({ groupIds: [cenario.gruposA[GRUPO_ADMINISTRADOR]] });
    const res = await membro.post("/api/admin/users/invite").send({ email: "c@teste.local", newWorkspaceName: "Casa C" });
    expect(res.status).toBe(403);
    expect(email.sendInviteEmail).not.toHaveBeenCalled();
  });

  it("cria o workspace com os grupos iniciais e o convidado como dono no Administrador", async () => {
    const res = await admin.post("/api/admin/users/invite").send({ email: "c@teste.local", newWorkspaceName: "Casa C" });
    expect(res.status).toBe(200);
    // Nao aparece nos pendentes do workspace A.
    expect((await admin.get("/api/admin/invites")).body).toEqual([]);

    const token = ultimoTokenDeConvite();
    expect((await request(app).get(`/api/auth/invites/${token}`)).body).toEqual({ email: "c@teste.local", workspaceName: "Casa C" });

    const agente = request.agent(app);
    const resgate = await agente.post(`/api/auth/invites/${token}/redeem`).send({ name: "Usuário C", senha: "outra-senha-123" });
    expect(resgate.status).toBe(200);
    expect(resgate.body.workspace.name).toBe("Casa C");
    expect(resgate.body.workspace.id).not.toBe(cenario.wsA.id);
    expect([...resgate.body.permissions].sort()).toEqual([...CATALOGO_PERMISSOES].sort());

    const [vinculo] = await db.select().from(workspaceMembers).where(eq(workspaceMembers.userId, resgate.body.id));
    expect(vinculo).toMatchObject({ workspaceId: resgate.body.workspace.id, role: "owner" });
    expect(await db.select().from(workspaces)).toHaveLength(3);

    // Workspace novo nasce vazio e isolado.
    expect((await agente.get("/api/categories")).body).toEqual([]);
    const grupos = await agente.get("/api/admin/groups");
    expect(grupos.body.map((g: any) => [g.name, g.memberCount])).toEqual([
      [GRUPO_ADMINISTRADOR, 1],
      [GRUPO_MEMBRO, 0],
      [GRUPO_LEITOR, 0],
    ]);

    const trilhaNova = await db.select().from(auditLog).where(eq(auditLog.workspaceId, resgate.body.workspace.id));
    expect(trilhaNova.map((l) => l.action)).toEqual(["workspace.created"]);
  });
});
