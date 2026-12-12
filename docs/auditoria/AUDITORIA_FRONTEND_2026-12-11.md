# Auditoria de front-end e UX — 2026-12-11

> **Documento reconstruído.** O relatório original (`AUDITORIA_FRONTEND_2026-12-11.md`) existia só no scratchpad da sessão de auditoria e não pôde ser recuperado. Este texto foi remontado a partir dos achados F1..F17 registrados nas "Agent notes" das issues do Linear (projeto P-DEV-9, `DEV-411` a `DEV-432`). Evidências citadas (`shots/`, `probe.json`) não estão no repositório. Medições e números são os das issues; nada foi remedido para este documento, exceto onde dito.

- **Base auditada:** HEAD `984924f`, local e produção (`https://meucontrole.cloud`).
- **Decisões do dono do produto (2026-12-12):** mobile entra no escopo; o azul atual (`221 83% 53%`) fica como cor de marca, nomeado em token.
- **Execução:** PR #3 (issues de `DEV-411` a `DEV-432`) e PR #4 (título da aba no login). `DEV-429` já estava no PR #2.

## Achados

| Achado | Severidade | Resumo | Issue |
| --- | --- | --- | --- |
| F1 | Crítico | Anel de foco sempre ligado; foco do teclado igual ao repouso (129 usos de `focus-ring`, 0 de `focus-visible:`) | `DEV-412` |
| F2 | Alto | Modais sem `role="dialog"`/`aria-modal`, Esc não fecha, foco não fica preso (7 modais no handoff) | `DEV-420` |
| F3 | Alto | Sem mobile: sidebar de 240px ocupa 61% a 390px; overflow horizontal escondido por `overflow-x-hidden` | `DEV-411`, `DEV-422` |
| F4 | Alto | Contraste: verde de entrada 2,30:1, vermelho de saída 3,78:1, `sidebar-muted` 2,31:1, subtítulo 4,48:1 | `DEV-411`, `DEV-413` |
| F5 | Médio | Lançamentos: (a) data ISO, (b) sem coluna de status, (c) riscado em pagos, (d) ordem do banco, (e) ações só no hover, (f) alvos < 24px | `DEV-414`, `DEV-415`, `DEV-421` |
| F6 | Médio | Dashboard: vencidos sem marcação; contador usa itens exibidos, não o total de pendentes | `DEV-416` |
| F7 | Médio | Cartão de métrica: ícone cobre o valor a 720px | `DEV-419` |
| F8 | Baixo | Categorias: tipo truncado; barra colorida sem legenda | `DEV-419` |
| F9 | Médio | "Pular para o conteúdo" após a sidebar (16 Tab); `th` sem `scope`; botões de ícone só com `title` | `DEV-411`, `DEV-421` |
| F10 | Médio | Login e telas públicas: sem `autocomplete`, sem `<main>`, erro sem `role="alert"`; plurais incorretos | `DEV-414`, `DEV-417` |
| F11 | Médio | `robots.txt`, `favicon.ico` e rotas inexistentes respondem 200 com a SPA; sem meta description, favicon, `noindex`; mesmo `<title>` em todas as rotas | `DEV-418` |
| F12 | Médio | Sem componentes base: 86 `<button>`, 30 repetições do botão primário, 15 cores fora dos tokens; Admin com cabeçalho próprio | `DEV-419` (parcial), `DEV-423` |
| F13 | Baixo | `@import` do Google Fonts cria cadeia de ~600 ms e depende de dois hosts externos | `DEV-425` |
| F14 | Baixo | Donut colore por índice (cor da categoria muda entre meses; "Educação" fica vermelha); sem equivalente textual | `DEV-427` |
| F15 | Baixo | Sem `prefers-reduced-motion`; `surface-card-hover` em 2 pontos; ~100 usos de `transition-smooth` | `DEV-411`, `DEV-426` |
| F16 | Baixo | Panorama Anual: Entradas sempre verde (inclusive R$ 0,00); saldo positivo preto, negativo vermelho | `DEV-427` |
| F17 | Baixo | Identidade genérica: azul padrão shadcn, logo Lucide `Wallet`, login só com o nome, gradientes nos cartões de método | `DEV-411`, `DEV-424` |

Fora da numeração F (registrados como issues de Backend/Infra): `DEV-429` rate limit contava logins bem-sucedidos; `DEV-430` `db:seed` com `kind` no lugar de `type` e sem transação; `DEV-431` sem cabeçalhos de segurança em produção; `DEV-432` mensagens da API sem acento.

## Divergências blueprint × código (seção 5 do relatório original)
Registradas em `DEV-428` e resolvidas em `docs/canonicos/UX_BLUEPRINT.md`:
- Recorrências: blueprint com 11 colunas, código com 6 → decidido manter a tabela enxuta e ajustar o doc.
- Panorama Anual: gráfico pedido pelo blueprint, código só com tabela → gráfico fica como evolução futura.
- Modal de lançamento: campo "Grupo" exposto → doc ajustado.
- Navegação: rótulo "Dashboard" e item "Usuários" (admin) → doc ajustado.

## Resultado da execução
- Todas as 22 issues concluídas. Verificação em produção em 2026-12-12 após o deploy do PR #3: CSP, HSTS, `nosniff`, `X-Frame-Options` e `Referrer-Policy` presentes e sem `x-powered-by`; `robots.txt` com `Disallow: /`; `favicon.svg` 200; login sem bloqueio de CSP e com a Inter servida pelo próprio domínio.
- Não validado: `db:seed` em banco descartável; medição Lighthouse nas telas.
- Pendente: gráfico do Panorama Anual (decisão de produto); rotas inexistentes ainda respondem 200 com a SPA (RUNBOOK, seção 8).
