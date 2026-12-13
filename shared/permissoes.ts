// Catalogo de permissoes e grupos iniciais (v2.0.0, DEV-443).
// Fonte: docs/canonicos/MODELO_DADOS.md, "Catalogo de permissoes" e "Grupos iniciais".
// Compartilhado entre backend (verificacao) e frontend (rotulos e o que mostrar).

export const RECURSOS_FINANCEIROS = [
  "categories",
  "payment_methods",
  "transactions",
  "recurrences",
  "goals",
  "reserve",
  "investments",
] as const;

export type RecursoFinanceiro = (typeof RECURSOS_FINANCEIROS)[number];

export const PERMISSAO_GERIR_ACESSOS = "access.manage";

export const CATALOGO_PERMISSOES: readonly string[] = [
  ...RECURSOS_FINANCEIROS.flatMap((r) => [`${r}.read`, `${r}.write`]),
  PERMISSAO_GERIR_ACESSOS,
];

export type Permissao = string;

export function permissaoValida(valor: unknown): valor is Permissao {
  return typeof valor === "string" && CATALOGO_PERMISSOES.includes(valor);
}

// `*.write` implica o `*.read` do mesmo recurso. Devolve sem repeticao, na ordem do catalogo.
export function normalizarPermissoes(lista: Iterable<string>): Permissao[] {
  const conjunto = new Set<string>();
  for (const p of lista) {
    if (!permissaoValida(p)) continue;
    conjunto.add(p);
    if (p.endsWith(".write")) conjunto.add(p.replace(/\.write$/, ".read"));
  }
  return CATALOGO_PERMISSOES.filter((p) => conjunto.has(p));
}

export const GRUPO_ADMINISTRADOR = "Administrador";
export const GRUPO_MEMBRO = "Membro";
export const GRUPO_LEITOR = "Leitor";

// Grupos criados em todo workspace, com isSystem = true (nao podem ser excluidos nem renomeados).
export const GRUPOS_INICIAIS: ReadonlyArray<{ name: string; permissions: readonly Permissao[] }> = [
  { name: GRUPO_ADMINISTRADOR, permissions: CATALOGO_PERMISSOES },
  { name: GRUPO_MEMBRO, permissions: RECURSOS_FINANCEIROS.flatMap((r) => [`${r}.read`, `${r}.write`]) },
  { name: GRUPO_LEITOR, permissions: RECURSOS_FINANCEIROS.map((r) => `${r}.read`) },
];
