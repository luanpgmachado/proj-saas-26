# DESIGN — Meu Controle

Resumo do sistema visual do front-end (`client/src`). A fonte canônica das decisões é `docs/canonicos/UX_BLUEPRINT.md` (Layout 3.1 e 3.2); os tokens vivem em `client/src/index.css` e `client/tailwind.config.ts`. Contexto de produto: `PRODUCT.md`.

## Marca
- Produto: **Meu Controle**. Marca-mãe: LifeStack (mascote Stacky).
- Voz: simples e acolhedora, para quem não é de finanças. Sem jargão, sem culpa ("venceu há 3 dias", não "atrasado").

## Cor
| Uso | Valor |
|---|---|
| Marca e ação (`--brand`, `--primary`) | `#0E4D45` |
| Hover e positivo (`--brand-2`, `--success`) | `#147066` |
| Luminoso, só em fundo escuro (`--brand-luminoso`) | `#3DB8A6` |
| Acento, nunca texto em fundo claro (`--destaque`) | `#D98E12` |
| Fundo papel / texto / verde claro | `#FAF8F3` / `#17201D` / `#E3EFE9` |
| Erro e "venceu" (`--destructive`) | `#B42318` |

Regras: valor de saída na cor do texto com "−", entrada em verde com "+"; vermelho só para o que pede ação. Categorias usam `lib/cores.ts` (sem âmbar, sem vermelho/verde).

## Tipografia
- Títulos e valores em destaque: Plus Jakarta Sans (`font-display`). Texto: Public Sans. Números com `tabular-nums`. Mínimo `text-xs` (12px).

## Componentes
- `CartaoMetrica`, `Selo` (com ícone opcional), `Modal`, `ModalConfirmacao`, `Tabela`/`Th`, `Botao`/`Campo`.
- `EstadoVazio` + `Stacky`: estado vazio com próximo passo. `ErroCarregar`: falha de carregamento com "Tentar de novo". `AvisoContext`: aviso de sucesso/erro no rodapé.

## Movimento e acessibilidade
- Só transições curtas de cor/opacidade; respeita `prefers-reduced-motion`.
- Foco visível, alvos de toque >= 40px, ações nunca dependem de hover, erros com `role="alert"`, barras de progresso com `role="progressbar"`.
- Desktop como referência; todas as telas funcionam em 390px.
