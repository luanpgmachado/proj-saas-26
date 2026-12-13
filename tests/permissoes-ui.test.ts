// O que o frontend mostra para cada grupo inicial (DEV-447). Logica pura: nao usa o banco.
import { describe, expect, it } from "vitest";
import { CATALOGO_PERMISSOES, GRUPOS_INICIAIS } from "@shared/permissoes";
import { PERMISSOES_DA_ROTA, podeAbrirRota } from "../client/src/lib/permissoes-ui";

const ROTAS_FINANCEIRAS = ["/", "/transactions", "/recurrences", "/annual", "/goals", "/investments", "/categories", "/payment-methods"];
const ROTAS_ACESSOS = ["/acessos/usuarios", "/acessos/grupos", "/acessos/auditoria"];

function verificador(permissoes: readonly string[]) {
  return (p: string) => permissoes.includes(p);
}

function grupo(nome: string) {
  return GRUPOS_INICIAIS.find((g) => g.name === nome)!.permissions;
}

describe("telas por permissão", () => {
  it("toda rota pede só permissões do catálogo", () => {
    for (const exigidas of Object.values(PERMISSOES_DA_ROTA)) {
      for (const p of exigidas) expect(CATALOGO_PERMISSOES).toContain(p);
    }
  });

  it("Administrador abre tudo, inclusive Acessos", () => {
    const pode = verificador(grupo("Administrador"));
    for (const rota of [...ROTAS_FINANCEIRAS, ...ROTAS_ACESSOS]) expect(podeAbrirRota(rota, pode)).toBe(true);
  });

  it("Membro e Leitor abrem as telas financeiras e não abrem Acessos", () => {
    for (const nome of ["Membro", "Leitor"]) {
      const pode = verificador(grupo(nome));
      for (const rota of ROTAS_FINANCEIRAS) expect(podeAbrirRota(rota, pode)).toBe(true);
      for (const rota of ROTAS_ACESSOS) expect(podeAbrirRota(rota, pode)).toBe(false);
    }
  });

  it("sem permissão nenhuma, nenhuma tela abre", () => {
    const pode = verificador([]);
    for (const rota of [...ROTAS_FINANCEIRAS, ...ROTAS_ACESSOS]) expect(podeAbrirRota(rota, pode)).toBe(false);
  });

  it("Dashboard e Panorama Anual dependem de transactions.read", () => {
    const pode = verificador(["categories.read", "goals.read"]);
    expect(podeAbrirRota("/", pode)).toBe(false);
    expect(podeAbrirRota("/annual", pode)).toBe(false);
    expect(podeAbrirRota("/goals", pode)).toBe(true);
  });

  it("Investimentos abre com a reserva ou com os investimentos", () => {
    expect(podeAbrirRota("/investments", verificador(["reserve.read"]))).toBe(true);
    expect(podeAbrirRota("/investments", verificador(["investments.read"]))).toBe(true);
  });
});
