// O que cada tela exige e como os recursos aparecem na UI (DEV-447).
// So decide o que mostrar: a barreira real e o backend (requirePermission, DEV-443).
import { PERMISSAO_GERIR_ACESSOS, type RecursoFinanceiro } from "@shared/permissoes";

export { PERMISSAO_GERIR_ACESSOS };

export const ROTULO_RECURSO: Record<RecursoFinanceiro, string> = {
  categories: "Categorias",
  payment_methods: "Métodos de pagamento",
  transactions: "Lançamentos",
  recurrences: "Recorrências",
  goals: "Metas",
  reserve: "Reserva de emergência",
  investments: "Investimentos",
};

/**
 * Permissoes de leitura que abrem cada tela. Basta uma da lista.
 * Dashboard e Panorama Anual leem os resumos, que pedem transactions.read.
 */
export const PERMISSOES_DA_ROTA: Record<string, string[]> = {
  "/": ["transactions.read"],
  "/transactions": ["transactions.read"],
  "/recurrences": ["recurrences.read"],
  "/annual": ["transactions.read"],
  "/goals": ["goals.read"],
  "/investments": ["reserve.read", "investments.read"],
  "/categories": ["categories.read"],
  "/payment-methods": ["payment_methods.read"],
  "/acessos/usuarios": [PERMISSAO_GERIR_ACESSOS],
  "/acessos/grupos": [PERMISSAO_GERIR_ACESSOS],
  "/acessos/auditoria": [PERMISSAO_GERIR_ACESSOS],
};

export function podeAbrirRota(rota: string, pode: (p: string) => boolean): boolean {
  const exigidas = PERMISSOES_DA_ROTA[rota];
  return !exigidas || exigidas.some(pode);
}

/** "2026-12-13T04:43:00Z" -> "13/12/2026 01:43" no fuso do navegador. */
export function formatarDataHora(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  const dois = (n: number) => String(n).padStart(2, "0");
  return `${dois(d.getDate())}/${dois(d.getMonth() + 1)}/${d.getFullYear()} ${dois(d.getHours())}:${dois(d.getMinutes())}`;
}

/** Data local dd/mm/aaaa de um timestamp (formatarData corta o ISO e usaria o dia em UTC). */
export function formatarDataLocal(iso: string | null | undefined): string {
  if (!iso) return "—";
  return formatarDataHora(iso).slice(0, 10);
}

/** Mensagem de erro para a tela. 403 vira a frase padrao do contrato. */
export function mensagemDeErro(err: unknown, padrao: string): string {
  if (err instanceof Error && err.message) return err.message;
  return padrao;
}
