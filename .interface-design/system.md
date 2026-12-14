# Sistema de UI (Financa Familiar)

> Atualizado em 2026-12-14: identidade visual segue o brand LifeStack. Paleta, fontes e regras de cartao valem conforme `docs/canonicos/UX_BLUEPRINT.md` (Layout 3.1), que prevalece sobre os nomes de token antigos abaixo.

## Direcao
Produto desktop-first, operado como planilha mensal viva. Prioridade maxima: legibilidade, previsibilidade e leitura de numeros (comparacao rapida).

Proibicoes (reforco do produto):
- Sem animacoes e sem efeitos.
- Sem decoracao gratuita.
- Sem densidade baixa que vire "dashboard de cartao".

## Mundo e linguagem visual
Metafora: papel + tinta + regua de tabela + caneta azul para acoes.

## Paleta (tokens)
Tokens vivem em `client/src/index.css` (CSS variables).

Principios:
- Superficies: papel (`--cor_papel` / `--cor_papel_2`) e painel (`--cor_painel`).
- Texto: tinta em 3 niveis (`--cor_tinta`, `--cor_tinta_2`, `--cor_tinta_3`).
- Divisorias: linhas sutis (`--cor_linha`, `--cor_linha_forte`).
- Acao: caneta azul (`--cor_acao`, `--cor_acao_2`).
- Semanticas: sucesso/perigo/aviso (usadas com parcimonia).

## Tipografia
- UI: `--fonte_ui` (neutra, alta legibilidade).
- Numeros: `--fonte_numero` (monospace). Sempre que o usuario comparar valores.
- `font-variant-numeric: tabular-nums` no `body`.

## Depth strategy
Somente bordas e camadas sutis (sem sombras).
- Cartoes/paineis: `border: 1px solid var(--cor_linha)` e fundo `--cor_painel`.
- Divisorias de tabela: `--cor_linha`.

## Espacamento
Base: 4px (`--espaco_1`) e multiplos ate `--espaco_6`.

## Componentes (padroes)
- Header:
  - Wrapper: `.header` + `.header-inner`.
  - A11y: `.skip-link` (aparece no foco) para pular ao conteudo.
- Layout global:
  - Grid: `.app-layout` (sidebar + conteudo).
  - Conteudo: `.app-conteudo` com `.container` interno.
- Menu lateral (navegacao global):
  - Wrapper: `.menu-lateral`.
  - Grupo: `.menu-grupo` + titulo `.menu-grupo-titulo`.
  - Itens: `.menu-item` (estado ativo: `.menu-item.active`).
  - Grupo ativo: `.menu-grupo.active` (destaque discreto do grupo atual).
  - A11y: foco visivel em links (`a:focus-visible`) e item ativo com `aria-current="page"`.
  - Scroll: `.menu-lateral` fica sticky para permanecer visivel durante a rolagem.
- Topo de pagina:
  - `.barra-topo` para alinhar titulo + acao principal.
  - Seletor de mes/ano: `.seletor-mes` + label `.seletor-mes-label` (fonte numero).
- Cartoes:
  - `.card` como unidade principal.
  - Assinatura: `.card--saldo` para destaque do Saldo (regua do saldo).
- Abas:
  - `.tabs` como segmented control (sem bordas pesadas).
- Tabelas:
  - Cabecalho com fundo `--cor_papel_2`.
  - Numeros alinhados a direita com `.text-right`/`.valor-direita` (monospace).
- Botoes:
  - Primario: `.btn-primary` (ou `button.primary` por compat).
  - Perigo: `.btn-danger`.
  - Pequeno: `.btn-sm` (acoes discretas de linha).
- Formularios:
  - `.form-group` e `.filters` para consistencia.
  - Estados de foco via `:focus-visible` (outline azul).

## Assinatura (o que nao pode sumir)
1. Numeros com textura de planilha: tabular + monospace onde importa.
2. Linhas e divisorias sutis (regua).
3. Saldo com maior peso visual (card destacado) sem "efeito", so hierarquia.

## Tokens de layout (navegacao)
- `--largura_max`: largura maxima do layout.
- `--largura_menu`: largura do menu lateral.
- `--gap_layout`: espacamento entre menu e conteudo.
- `--altura_header`: referencia de altura do header para calculo de sticky.
