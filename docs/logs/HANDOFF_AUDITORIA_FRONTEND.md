# Handoff: continuidade da auditoria de front-end / UI-UX / design system

Data: 2026-12-11 · Origem: sessões "Auditoria Front-end e Design System" e "resolver skills" · Branch com este arquivo: `claude/eloquent-wright-yi44gv`

## 1. Objetivo

Retomar a auditoria de front-end, UI/UX e design system de **meucontrole.cloud** (app de finanças familiares, repo `luanpgmachado/proj-saas-26`). A auditoria inicial já foi entregue (seção 4). O que falta está na seção 6.

**A nova sessão não precisa de skills para continuar.** As skills foram resolvidas (seção 3), mas tudo o que falta pode ser feito com Playwright, Lighthouse, `curl` e leitura de código. Use as skills só se estiverem disponíveis e ajudarem.

## 2. Regras que valem (AGENTS.md)

- Chat em PT-BR. Fluxo PDCA. Ler `docs/canonicos/*` antes de qualquer proposta.
- Mudança de requisito: **atualizar doc canônico antes do código**.
- Papel Frontend não mexe em `server/` (a mensagem de login inválido é Backend).
- Não implementar nada sem pedido explícito. A auditoria é somente leitura.
- Linear (projeto e issues) e `PDCA_LOG.md`: **não foram feitos**; só fazer se o usuário confirmar.
- Remote esperado pelo AGENTS.md é SSH. Em sessão cloud o remote é HTTPS e **não deve ser alterado**. Perguntar antes de commitar algo além deste handoff.
- Nunca pedir senha no chat. Credenciais só pelo formulário seguro (`request_credential`).

## 3. Estado das skills e do ambiente

| Item | Estado |
|---|---|
| Ambiente `proj-saas-26 (auditoria meucontrole.cloud)` (`env_016PW1LwUiqDkkVDz3JGXUh3`) | Rede limitada: só `meucontrole.cloud` + registries + host da Firecrawl |
| Chave Firecrawl | Salva como network secret para `api.firecrawl.dev`. Testada: scrape e search OK (HTTP 200) |
| `FIRECRAWL_API_KEY=proxy-injected` | Variável do ambiente. Valor fictício; o proxy injeta a chave real |
| Setup script `npm install -g firecrawl-cli` | Salvo, **não validado** em sessão nova. Conferir com `firecrawl --version`; se faltar, rodar o comando à mão |
| Skills `firecrawl-qa`, `-seo-audit`, `-competitive-intel`, `-website-design-clone` | Em `.claude/skills/` no branch `claude/eloquent-wright-yi44gv` (commit `chore: adiciona skills Firecrawl`) |
| Skill `ui-ux-pro-max` v2.15.0 | Idem, mesmo branch. Scripts Python locais, sem rede. Busca testada |
| `winning-funnel-teardown` | **Não encontrada** em fonte pública. Pendente: usuário informar a origem. Baixa utilidade (produto fechado, sem funil público) |

As skills só carregam se a sessão partir desse branch (ou depois que ele for mergeado). Para a auditoria, são opcionais.

## 4. Resultado da auditoria já entregue

Escopo: público ao vivo (login, esqueci-senha, criar-conta, rotas protegidas) + telas internas renderizadas **localmente**, com API mockada, no HEAD `984924f`. Não foi visto nada autenticado em produção.

Governança: `CONTEXT.md` e `RULES.md` fixam "legibilidade acima de estética", desktop-first, sem animações, sem modais não previstos, sem elementos decorativos. "Premium" aqui significa precisão e acabamento, não efeito visual.

**Notas (0–10, avaliação da sessão anterior):** identidade desktop 7,5 · tipografia 7 · cores/contraste 5 · componentes 6 · responsividade desktop 8 · **mobile/tablet 2** · usabilidade 6,5 · acessibilidade 5 · performance pública 9,5 · **SEO técnico 3** · conversão n/a (produto fechado, cadastro por convite).

**Lighthouse (login / esqueci-senha / criar-conta):** performance 97–100, acessibilidade 97/97/80, boas práticas 96, SEO 82. Mobile: FCP/LCP ≈ 2 s; CLS e TBT = 0.

**Achados:**

| ID | Achado | Impacto | Esforço | Evidência |
|---|---|---|---|---|
| A1 | `.focus-ring` usa `ring-2` sem `focus-visible:`; anel azul de 4px sempre ligado | Alto | Baixo | `client/src/index.css` ~L99; 130 usos, só 1 com `focus:` |
| A2 | Contraste abaixo de 4,5:1: `destructive` 3,78 · `success` 2,30 · `warning` 2,13 · `sidebar-muted` 2,31 | Alto | Baixo | Calculado dos tokens HSL; Lighthouse reprovou `criar-conta` |
| A3 | Erros sem semântica: sem `role="alert"`/`aria-live`; textos sem acento ("email ou senha invalidos" em `server/routes.ts:50`; "Nao foi possivel salvar o lancamento" em `ModalLancamento.tsx`); campos de login sem `autocomplete`; `criar-conta` sem `<main>` | Médio | Baixo | |
| A4 | Mobile/tablet quebrado: sidebar fixa de 240px em 390px; overflow horizontal 556px (Lançamentos), 351px (Recorrências), 126px (tablet 820) | Alto | Médio | `BarraLateral.tsx` só com `w-60`/`w-16`. **Exige decisão de produto** (blueprint diz "não mobile-first") |
| A5 | 7 modais sem `role="dialog"`, `aria-modal`, Esc ou foco preso | Médio | Médio | `ModalLancamento`, `ModalConfirmacao`, `Categories`, `AdminUsers`, `Investments`, `PaymentMethods`, `Goals` |
| A6 | Data técnica `2026-12-05` (`Transactions.tsx:344`); "1 recorrências ativas" (`Recurrences.tsx:279`); subtítulo truncado em Categorias; `#e5e7eb` hardcoded (`Dashboard.tsx:103`); `bg-red-500` fora dos tokens; 52 `any`; 76 `text-xs` e 7 `text-[11px]` | Médio | Baixo | |
| A7 | SEO: `/robots.txt`, `/sitemap.xml`, `/favicon.ico`, `/manifest.json` devolvem o HTML da SPA com 200; sem meta description, favicon, OG, `theme-color`, `noindex`; mesmo `<title>` em todas as rotas; rota inexistente = login com 200 | Médio | Baixo | Prioridade real: `noindex`, favicon, título por tela |
| A8 | Divergências blueprint × código: Recorrências com 6 colunas (blueprint pede 11); "Usuários" na sidebar fora do mapa; gradiente nos cartões de método; `surface-card-hover` com `translateY(-2px)` | Baixo | Baixo | Decidir: atualizar doc ou código (doc primeiro) |

**Pontos bons:** hierarquia dos 4 cards de métricas, `tabular-nums` consistente, valores alinhados à direita, skip link, landmarks, sidebar sticky, performance pública, estados vazios de filtro.

**Plano priorizado (do relatório original):**
1. `focus-visible` no `.focus-ring` (A1) · 2. escurecer cores semânticas ≥ 4,5:1 (A2) · 3. data pt-BR, plural, acentos, `autocomplete` (A3, A6) · 4. `role="alert"` e `<main>` (A3) · 5. favicon, `noindex`, título por rota, meta description (A7) · 6. componente único de modal acessível (A5) · 7. truncamento e escala de texto (A6) · 8. alinhar blueprint × código (A8, doc primeiro) · 9. responsividade mínima: sidebar em gaveta e tabelas com rolagem (A4, decisão de produto) · 10. estados vazios e feedback pós-ação (validar com dados reais).
Itens 1–5 cabem num único PR de Frontend, sem mudar contrato de API.

## 5. O que se perdeu e o que NÃO é confiável

- **Screenshots** (`.playwright-mcp/auditoria/`: `01-login-desktop.png`, `04-login-390.png`, `05-login-erro.png`, `mobile-dashboard.png`, `desktop-categorias.png`) e as métricas brutas ficaram no container da sessão anterior, que é efêmero. **Não estão no repositório.** Se precisar das imagens, refazer a captura.
- O branch `claude/trusting-hypatia-v7cjwf` da sessão de auditoria **não foi enviado ao GitHub**. O relatório existe só no chat; a seção 4 é o registro.
- Contraste (A2) foi calculado dos tokens, não medido em render. Vale confirmar com Playwright.
- Preços de Organizze e Mobills (R$ 14,90–18 e R$ 19,90–35/mês) vieram de buscas rápidas e divergem entre fontes. **Não tratar como confirmados.** Não existe teardown confiável de Monarch, Copilot ou YNAB.
- Não foi verificado se o build publicado é o HEAD `984924f` (`Last-Modified` da produção: 03/08/2026).
- Foi feito um login com credenciais falsas (`teste@example.com`) em produção, uma vez, para ver a mensagem de erro. Não repetir sem necessidade.

## 6. Pendências, em ordem sugerida

1. **Validar o ambiente:** `firecrawl --version`; `FIRECRAWL_API_KEY=proxy-injected firecrawl scrape https://meucontrole.cloud --format markdown`. Se o setup script falhou, anotar e instalar à mão.
2. **Decisão do usuário (bloqueia A4/A8):** mobile entra no escopo do produto? Se sim, atualizar `CONTEXT.md` e `UX_BLUEPRINT.md` antes de qualquer código.
3. **Telas autenticadas em produção:** pedir ao usuário uma conta de teste de baixo privilégio, com senha fornecida fora do chat. Sem ela, manter a versão local mockada e declarar a limitação.
4. **Confirmar o build:** comparar produção com o HEAD (hash dos assets, comportamento do foco em A1).
5. **Concorrência (parte fraca):** com a Firecrawl funcionando, tirar capturas e preços dos concorrentes. Hosts novos precisam ser liberados no ambiente (pedir aprovação; não testar hosts). Referência mais próxima pelo posicionamento: Organizze.
6. **Segunda checagem de QA e SEO:** repetir os achados A1, A2, A7 por outra ferramenta (Firecrawl ou Lighthouse) para confirmar.
7. **Governança:** só com confirmação do usuário, criar projeto/issues no Linear (Plan do PDCA) e registrar em `docs/logs/PDCA_LOG.md`.
8. **Pendentes menores:** origem do `winning-funnel-teardown`; validar o setup script do ambiente.

## 7. Como trabalhar sem as skills

| Necessidade | Alternativa |
|---|---|
| QA do site ao vivo | Playwright (pré-instalado; `chromium.launch()` sem opções) em 1440, 820 e 390 px |
| SEO e performance | Lighthouse com `--chrome-flags="--headless --no-sandbox"` e o Chromium em `/opt/pw-browsers/chromium` |
| Extração do design system | Ler `client/src/index.css` e `tailwind.config.ts`; amostrar `getComputedStyle` via Playwright |
| Inteligência competitiva | `firecrawl scrape` / `firecrawl search` (chave já no ambiente) |
| Orientação de UI/UX | Usar o conhecimento direto e `docs/canonicos/UX_BLUEPRINT.md` como fonte de verdade |

## 8. Prompt inicial sugerido para a nova sessão

> Leia `docs/logs/HANDOFF_AUDITORIA_FRONTEND.md` e `AGENTS.md`. Continue a auditoria de front-end de meucontrole.cloud a partir da seção 6, sem depender de skills. Não implemente nada e não crie issues no Linear sem eu confirmar. Comece validando o ambiente (item 1) e me pergunte as decisões dos itens 2 e 3.
