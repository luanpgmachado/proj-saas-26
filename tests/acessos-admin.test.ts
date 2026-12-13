// Governanca de acessos pelo admin (DEV-445). Contrato: docs/canonicos/API_CONTRACT.md,
// secoes "Acessos (somente access.manage)" e "Sessao web".
//
// - Cada acao exige access.manage (ponte ate a DEV-443: admin da plataforma), atua so no
//   workspace de quem chama e gera linha no audit_log.
// - Bloquear derruba a sessao web, revoga os refresh tokens e o access token ainda valido
//   deixa de servir na requisicao seguinte.
// - Nenhum e-mail real: server/email.ts e substituido por funcoes falsas.
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import { eq } from "drizzle-orm";
import type TestAgent from "supertest/lib/agent";
import { auditLog, tokens, users } from "@shared/schema";
import { SENHA, app, db, encerrarBanco, entrar, montarCenario, type Cenario } from "./helpers/cenario";

const email = vi.hoisted(() => ({
  sendInviteEmail: vi.fn(async (_email: string, _token: string) => {}),
  sendResetPasswordEmail: vi.fn(async (_email: string, _token: string) => {}),
}));
vi.mock("../server/email", () => email);

const MENSAGEM_BLOQUEIO = "Acesso bloqueado. Fale com o administrador.";
const SEM_PERMISSAO = "Você não tem permissão para esta ação.";

let cenario: Cenario;
let admin: TestAgent; // usuario A: owner do workspace A e admin da plataforma
let membro: TestAgent; // usuario A2: member do workspace A, sem access.manage

// Cada login que falha conta no rate limit por IP (5 em 15 min): um IP por chamada.
let ipSeq = 0;
function login(emailUsuario: string, caminho = "/api/auth/login") {
  ipSeq += 1;
  return request(app)
    .post(caminho)
    .set("X-Forwarded-For", `10.45.0.${ipSeq}`)
    .send({ email: emailUsuario, senha: SENHA });
}

async function trilha() {
  return db.select().from(auditLog).orderBy(auditLog.id);
}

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

describe("permissão access.manage", () => {
  it("quem não tem access.manage recebe 403 em todas as rotas de Acessos", async () => {
    const id = cenario.usuarioA.id;
    const chamadas: [string, () => Promise<request.Response>][] = [
      ["GET /admin/users", () => membro.get("/api/admin/users")],
      ["GET /admin/invites", () => membro.get("/api/admin/invites")],
      ["GET /admin/audit", () => membro.get("/api/admin/audit")],
      ["POST /admin/users/invite", () => membro.post("/api/admin/users/invite").send({ email: "novo@teste.local" })],
      ["PATCH /admin/users/:id", () => membro.patch(`/api/admin/users/${id}`).send({ name: "X" })],
      ["POST block", () => membro.post(`/api/admin/users/${id}/block`)],
      ["POST unblock", () => membro.post(`/api/admin/users/${id}/unblock`)],
      ["POST reset-password", () => membro.post(`/api/admin/users/${id}/reset-password`)],
      ["DELETE /admin/users/:id", () => membro.delete(`/api/admin/users/${id}`)],
    ];
    for (const [rota, chamar] of chamadas) {
      const res = await chamar();
      expect(res.status, rota).toBe(403);
      expect(res.body?.error, rota).toBe(SEM_PERMISSAO);
    }
    const [usuarioA] = await db.select().from(users).where(eq(users.id, id));
    expect(usuarioA.status).toBe("active");
    expect(await trilha()).toHaveLength(0);
  });

  it("sem sessão, as rotas de Acessos respondem 401", async () => {
    const res = await request(app).get("/api/admin/users");
    expect(res.status).toBe(401);
  });
});

describe("escopo do workspace", () => {
  it("lista só os usuários do workspace do admin, com status, posse e último login", async () => {
    const res = await admin.get("/api/admin/users");
    expect(res.status).toBe(200);
    const lista = res.body as any[];
    expect(lista.map((u) => u.email).sort()).toEqual([cenario.usuarioA.email, cenario.usuarioA2.email].sort());
    const a2 = lista.find((u) => u.id === cenario.usuarioA2.id);
    expect(a2).toMatchObject({ status: "active", role: "member", isAdmin: false });
    expect(a2.lastLoginAt).not.toBeNull();
    expect(a2).not.toHaveProperty("passwordHash");
  });

  it("usuário de outro workspace responde 404 e não é alterado", async () => {
    const idB = cenario.usuarioB.id;
    for (const chamar of [
      () => admin.patch(`/api/admin/users/${idB}`).send({ name: "Invadido" }),
      () => admin.post(`/api/admin/users/${idB}/block`),
      () => admin.post(`/api/admin/users/${idB}/unblock`),
      () => admin.post(`/api/admin/users/${idB}/reset-password`),
      () => admin.delete(`/api/admin/users/${idB}`),
    ]) {
      expect((await chamar()).status).toBe(404);
    }
    const [usuarioB] = await db.select().from(users).where(eq(users.id, idB));
    expect(usuarioB).toMatchObject({ name: cenario.usuarioB.name, status: "active" });
    expect(email.sendResetPasswordEmail).not.toHaveBeenCalled();
    expect(await trilha()).toHaveLength(0);
  });

  it("a trilha de um workspace não aparece para o admin de outro", async () => {
    await admin.post(`/api/admin/users/${cenario.usuarioA2.id}/block`).expect(200);
    await db.update(users).set({ isAdmin: true }).where(eq(users.id, cenario.usuarioB.id));
    const adminB = await entrar(cenario.usuarioB.email);
    const res = await adminB.get("/api/admin/audit");
    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
  });
});

describe("bloquear e desbloquear", () => {
  it("bloquear derruba a sessão aberta, recusa o login e registra na trilha", async () => {
    expect((await membro.get("/api/categories")).status).toBe(200);

    const res = await admin.post(`/api/admin/users/${cenario.usuarioA2.id}/block`);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ id: cenario.usuarioA2.id, status: "blocked" });

    const depois = await membro.get("/api/categories");
    expect([401, 403]).toContain(depois.status);
    const loginWeb = await login(cenario.usuarioA2.email);
    expect(loginWeb.status).toBe(403);
    expect(loginWeb.body?.error).toBe(MENSAGEM_BLOQUEIO);
    const loginToken = await login(cenario.usuarioA2.email, "/api/auth/mobile/login");
    expect(loginToken.status).toBe(403);
    expect(loginToken.body?.error).toBe(MENSAGEM_BLOQUEIO);

    const linhas = await trilha();
    expect(linhas).toHaveLength(1);
    expect(linhas[0]).toMatchObject({
      action: "user.blocked",
      actorUserId: cenario.usuarioA.id,
      workspaceId: cenario.wsA.id,
      targetType: "user",
      targetId: String(cenario.usuarioA2.id),
    });
  });

  it("bloquear vale na hora para o login por token: access token recusado e refresh revogado", async () => {
    const par = await login(cenario.usuarioA2.email, "/api/auth/mobile/login");
    expect(par.status).toBe(200);
    const bearer = `Bearer ${par.body.accessToken}`;
    expect((await request(app).get("/api/categories").set("Authorization", bearer)).status).toBe(200);

    await admin.post(`/api/admin/users/${cenario.usuarioA2.id}/block`).expect(200);

    const comAccess = await request(app).get("/api/categories").set("Authorization", bearer);
    expect(comAccess.status).toBe(403);
    expect(comAccess.body?.error).toBe(MENSAGEM_BLOQUEIO);
    const me = await request(app).get("/api/auth/me").set("Authorization", bearer);
    expect(me.status).toBe(403);
    const refresh = await request(app).post("/api/auth/mobile/refresh").send({ refreshToken: par.body.refreshToken });
    expect(refresh.status).toBe(401);
  });

  it("desbloquear devolve o acesso e registra na trilha", async () => {
    await admin.post(`/api/admin/users/${cenario.usuarioA2.id}/block`).expect(200);
    const res = await admin.post(`/api/admin/users/${cenario.usuarioA2.id}/unblock`);
    expect(res.status).toBe(200);
    expect(res.body.status).toBe("active");

    const agente = await entrar(cenario.usuarioA2.email);
    expect((await agente.get("/api/categories")).status).toBe(200);
    expect((await trilha()).map((l) => l.action)).toEqual(["user.blocked", "user.unblocked"]);
  });

  it("repetir bloqueio ou desbloqueio não duplica a trilha", async () => {
    await admin.post(`/api/admin/users/${cenario.usuarioA2.id}/block`).expect(200);
    await admin.post(`/api/admin/users/${cenario.usuarioA2.id}/block`).expect(200);
    await admin.post(`/api/admin/users/${cenario.usuarioA.id}/unblock`).expect(200);
    expect((await trilha()).map((l) => l.action)).toEqual(["user.blocked"]);
  });
});

describe("proteções", () => {
  it("admin não se bloqueia, não se exclui e não tira o próprio admin", async () => {
    const id = cenario.usuarioA.id;
    expect((await admin.post(`/api/admin/users/${id}/block`)).status).toBe(400);
    expect((await admin.delete(`/api/admin/users/${id}`)).status).toBe(400);
    expect((await admin.patch(`/api/admin/users/${id}`).send({ isAdmin: false })).status).toBe(400);
    const [usuarioA] = await db.select().from(users).where(eq(users.id, id));
    expect(usuarioA).toMatchObject({ status: "active", isAdmin: true });
    expect(await trilha()).toHaveLength(0);
  });

  it("workspace não fica sem dono", async () => {
    // A e o unico owner: nao pode virar member.
    expect((await admin.patch(`/api/admin/users/${cenario.usuarioA.id}`).send({ role: "member" })).status).toBe(400);

    // Com A2 tambem owner, A pode passar a posse.
    await admin.patch(`/api/admin/users/${cenario.usuarioA2.id}`).send({ role: "owner" }).expect(200);
    const res = await admin.patch(`/api/admin/users/${cenario.usuarioA.id}`).send({ role: "member" });
    expect(res.status).toBe(200);
    expect(res.body.role).toBe("member");

    // Agora A2 e o unico owner: nao pode ser excluido nem virar member.
    expect((await admin.delete(`/api/admin/users/${cenario.usuarioA2.id}`)).status).toBe(400);
    expect((await admin.patch(`/api/admin/users/${cenario.usuarioA2.id}`).send({ role: "member" })).status).toBe(400);
  });

  it("não existe cadastro aberto", async () => {
    for (const caminho of ["/api/auth/register", "/api/auth/signup", "/api/users"]) {
      const res = await request(app).post(caminho).send({ email: "x@teste.local", senha: SENHA, name: "X" });
      expect([401, 404]).toContain(res.status);
    }
    const criados = await db.select().from(users).where(eq(users.email, "x@teste.local"));
    expect(criados).toHaveLength(0);
  });
});

describe("editar", () => {
  it("edita nome, e-mail e posse, e a trilha guarda o antes e o depois", async () => {
    const res = await admin
      .patch(`/api/admin/users/${cenario.usuarioA2.id}`)
      .send({ name: "Novo Nome", email: "NOVO@teste.local", role: "owner" });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ name: "Novo Nome", email: "novo@teste.local", role: "owner" });

    const [linha] = await trilha();
    expect(linha.action).toBe("user.updated");
    expect(linha.metadata).toEqual({
      mudancas: {
        name: { de: cenario.usuarioA2.name, para: "Novo Nome" },
        email: { de: cenario.usuarioA2.email, para: "novo@teste.local" },
        role: { de: "member", para: "owner" },
      },
    });
  });

  it("e-mail de outra conta ou inválido responde 400", async () => {
    const duplicado = await admin.patch(`/api/admin/users/${cenario.usuarioA2.id}`).send({ email: cenario.usuarioB.email });
    expect(duplicado.status).toBe(400);
    const invalido = await admin.patch(`/api/admin/users/${cenario.usuarioA2.id}`).send({ email: "sem-arroba" });
    expect(invalido.status).toBe(400);
    expect((await admin.patch(`/api/admin/users/${cenario.usuarioA2.id}`).send({ role: "chefe" })).status).toBe(400);
    expect(await trilha()).toHaveLength(0);
  });
});

describe("reset de senha pelo admin", () => {
  it("envia o e-mail de redefinição sem expor senha nem token na resposta ou na trilha", async () => {
    const res = await admin.post(`/api/admin/users/${cenario.usuarioA2.id}/reset-password`);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ success: true });

    expect(email.sendResetPasswordEmail).toHaveBeenCalledTimes(1);
    const [destino, tokenEnviado] = email.sendResetPasswordEmail.mock.calls[0];
    expect(destino).toBe(cenario.usuarioA2.email);

    const linhas = await trilha();
    expect(linhas.map((l) => l.action)).toEqual(["user.password_reset_sent"]);
    expect(JSON.stringify(linhas)).not.toContain(tokenEnviado);

    // O link enviado funciona no fluxo normal de redefinicao.
    const valido = await request(app).get(`/api/auth/reset-password/${tokenEnviado}`);
    expect(valido.status).toBe(200);
  });

  it("falha no envio responde 502 e não registra envio", async () => {
    email.sendResetPasswordEmail.mockRejectedValueOnce(new Error("smtp fora"));
    const res = await admin.post(`/api/admin/users/${cenario.usuarioA2.id}/reset-password`);
    expect(res.status).toBe(502);
    expect(await trilha()).toHaveLength(0);
  });
});

describe("convite", () => {
  it("convida por e-mail, lista o convite pendente e registra na trilha", async () => {
    const res = await admin.post("/api/admin/users/invite").send({ email: "Nova@Teste.local" });
    expect(res.status).toBe(200);
    expect(email.sendInviteEmail).toHaveBeenCalledWith("nova@teste.local", expect.any(String));

    const convites = await admin.get("/api/admin/invites");
    expect(convites.status).toBe(200);
    expect(convites.body.map((c: any) => c.email)).toEqual(["nova@teste.local"]);
    expect(convites.body[0]).not.toHaveProperty("tokenHash");

    const linhas = await trilha();
    expect(linhas).toHaveLength(1);
    expect(linhas[0]).toMatchObject({ action: "user.invited", targetType: "invite", metadata: { email: "nova@teste.local" } });
  });

  it("e-mail já cadastrado ou workspace novo respondem 400", async () => {
    expect((await admin.post("/api/admin/users/invite").send({ email: cenario.usuarioB.email })).status).toBe(400);
    expect(
      (await admin.post("/api/admin/users/invite").send({ email: "nova@teste.local", newWorkspaceName: "Casa C" })).status,
    ).toBe(400);
    expect(email.sendInviteEmail).not.toHaveBeenCalled();
    expect(await db.select().from(tokens)).toHaveLength(0);
  });
});

describe("excluir", () => {
  it("exclui, derruba a sessão do excluído e registra na trilha", async () => {
    const res = await admin.delete(`/api/admin/users/${cenario.usuarioA2.id}`);
    expect(res.status).toBe(200);
    expect((await membro.get("/api/categories")).status).toBe(401);

    const linhas = await trilha();
    expect(linhas).toHaveLength(1);
    expect(linhas[0]).toMatchObject({ action: "user.deleted", targetId: String(cenario.usuarioA2.id) });
  });
});

describe("trilha de auditoria", () => {
  it("lista mais recentes primeiro, pagina por before e limita o tamanho", async () => {
    const id = cenario.usuarioA2.id;
    await admin.post(`/api/admin/users/${id}/block`).expect(200);
    await admin.post(`/api/admin/users/${id}/unblock`).expect(200);
    await admin.patch(`/api/admin/users/${id}`).send({ name: "Outro" }).expect(200);

    const tudo = await admin.get("/api/admin/audit");
    expect(tudo.status).toBe(200);
    expect(tudo.body.map((e: any) => e.action)).toEqual(["user.updated", "user.unblocked", "user.blocked"]);
    expect(tudo.body[0].actor).toEqual({ id: cenario.usuarioA.id, name: cenario.usuarioA.name });

    const pagina = await admin.get(`/api/admin/audit?limit=1&before=${tudo.body[0].id}`);
    expect(pagina.body.map((e: any) => e.action)).toEqual(["user.unblocked"]);

    expect((await admin.get("/api/admin/audit?limit=500")).status).toBe(400);
    expect((await admin.get("/api/admin/audit?before=abc")).status).toBe(400);
  });
});

describe("login", () => {
  it("login web e por token atualizam o último login e devolvem o status", async () => {
    await db.update(users).set({ lastLoginAt: null }).where(eq(users.id, cenario.usuarioB.id));

    const web = await login(cenario.usuarioB.email);
    expect(web.status).toBe(200);
    expect(web.body.status).toBe("active");
    const [depoisWeb] = await db.select().from(users).where(eq(users.id, cenario.usuarioB.id));
    expect(depoisWeb.lastLoginAt).not.toBeNull();

    await db.update(users).set({ lastLoginAt: null }).where(eq(users.id, cenario.usuarioB.id));
    const token = await login(cenario.usuarioB.email, "/api/auth/mobile/login");
    expect(token.status).toBe(200);
    expect(token.body.user.status).toBe("active");
    const [depoisToken] = await db.select().from(users).where(eq(users.id, cenario.usuarioB.id));
    expect(depoisToken.lastLoginAt).not.toBeNull();
  });

  it("senha errada de usuário bloqueado responde 401, sem revelar o bloqueio", async () => {
    await db.update(users).set({ status: "blocked" }).where(eq(users.id, cenario.usuarioB.id));
    ipSeq += 1;
    const res = await request(app)
      .post("/api/auth/login")
      .set("X-Forwarded-For", `10.45.0.${ipSeq}`)
      .send({ email: cenario.usuarioB.email, senha: "errada" });
    expect(res.status).toBe(401);
  });
});
