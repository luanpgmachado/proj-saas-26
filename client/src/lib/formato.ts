/** Formatadores compartilhados: datas e plurais ao usuário (nunca ISO). */

/** "2026-12-05" -> "05/12/2026". Aceita ISO com hora. */
export function formatarData(dataISO: string | null | undefined): string {
  if (!dataISO) return "—";
  const [ano, mes, dia] = String(dataISO).slice(0, 10).split("-");
  if (!ano || !mes || !dia) return String(dataISO);
  return `${dia}/${mes}/${ano}`;
}

/** "2026-12-05" -> "05/12" (listas compactas). */
export function formatarDiaMes(dataISO: string): string {
  const [, mes, dia] = String(dataISO).slice(0, 10).split("-");
  return `${dia}/${mes}`;
}

/** plural(1, "lançamento", "lançamentos") -> "1 lançamento" ; plural(0, ...) -> "0 lançamentos". */
export function plural(n: number, singular: string, pluralForma: string): string {
  return `${n} ${n === 1 ? singular : pluralForma}`;
}

/** Data de hoje (YYYY-MM-DD) no fuso local; toISOString() usaria UTC e antecipa o dia à noite no Brasil. */
export function hojeISO(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
