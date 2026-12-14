# Registro PDCA

## 2026-12-13 — Seção Acessos e telas por permissão (DEV-447)
- **Plan:** Fase 3 da v2.0.0, sobre a branch da `DEV-443` (o frontend usa `permissions` e `workspace` do AuthUser e as rotas de grupos). Seguir `UX_BLUEPRINT.md` ("Comportamento por permissão" e "Seção Acessos"). O frontend só decide o que mostrar; a barreira é o backend.
- **Do:**
  - `AuthContext`: usuário com `status`, `workspace` e `permissions`, mais `pode(permissão)`. `lib/api.ts`: tipos do contrato e rotas de Acessos (convites, bloqueio, reset, grupos, catálogo, auditoria); `403` de usuário bloqueado volta ao login.
  - `lib/permissoes-ui.ts`: rota -> permissões, rótulos dos recursos e datas locais. `App.tsx`: rotas `/acessos/*`, `/admin/users` e `/acessos` redirecionam, rota sem permissão mostra "Você não tem acesso a esta tela." (`components/SemAcesso.tsx`). `BarraLateral`: itens filtrados por permissão, grupo Acessos com `access.manage`, nome do workspace sob o nome do produto.
  - `pages/acessos/`: Usuários (convite com grupo ou workspace novo para admin da plataforma, tabela que vira lista até `sm`, editar nome/e-mail/grupos/posse, bloquear, desbloquear, redefinição de senha, excluir, motivo em texto quando a ação está desligada, convites pendentes), Grupos e permissões (formulário inline no topo, Ler/Editar por área, Editar marca Ler, grupos padrão com nome fixo, Administrador sem desmarcar, excluir só sem membros e não padrão) e Auditoria (somente leitura, "Carregar mais"). `pages/AdminUsers.tsx` removida.
  - Botões de gravar escondidos sem `.write` em Dashboard, Lançamentos, Recorrências (inclui "Gerar Mês"), Categorias, Métodos de Pagamento, Metas e Investimentos/Reserva. `CreateAccount` mostra o workspace do convite.
- **Check:** `tsc` (client e server), `npm run build` e `npm test` 116 de 116 (6 novos em `tests/permissoes-ui.test.ts`). Sem conferência visual em navegador nesta máquina (sem navegador instalado): a tela em 390px fica para o Luan conferir.
- **Act:** Merge só depois do PR da `DEV-443`. Produção depende da janela da `0004`. Mensagem inline de `403` nas telas antigas segue como estava (erros de gravação nelas vão para o console); como os botões somem sem `.write`, o caso fica raro.

## 2026-12-13 — Grupos de acesso e permissões por workspace (DEV-443)
- **Plan:** Fase 3 da v2.0.0. Contrato já escrito pela `DEV-434` (`API_CONTRACT.md`, "Entidades de acesso" e "Acessos"; `MODELO_DADOS.md`, tabelas de grupos). Trocar a ponte da `DEV-445` (`access.manage` = `isAdmin`) por permissões vindas dos grupos, conferidas em toda rota. Risco: o código novo não sobe sem as tabelas de grupos, então a migração vai antes do deploy.
- **Do:**
  - `shared/permissoes.ts`: catálogo (`<recurso>.read/.write` dos 7 recursos financeiros + `access.manage`), normalização (editar inclui ler) e grupos iniciais.
  - `shared/schema.ts` + `migrations/0004_grupos_de_acesso.sql` + `rollback/0004_grupos_de_acesso_down.sql` + `scripts/db/verificar_0004.sql`: tabelas de grupos, colunas novas em `tokens`, grupos iniciais, vínculo de quem já existe (dono ou `isAdmin` no Administrador, os demais no Membro) e destino dos convites pendentes. Não executado em produção.
  - `server/auth.ts`: `requirePermission(...)` substitui `requireAccessManage`; `403` "Você não tem permissão para esta ação."; permissões lidas uma vez por requisição.
  - `server/routes.ts`: permissão em toda rota financeira (`.read` para GET, `.write` para gravar; resumos do mês e do ano com `transactions.read`; aportes com a permissão do pai); `/admin/*` com `access.manage`; AuthUser com `workspace` e `permissions` (login web, por token, refresh, `/auth/me`, resgate); rotas de grupos e catálogo; `groupIds` no AdminUser e no PATCH; convite com `groupId` (padrão Membro) ou `newWorkspaceName` (só `isAdmin`); resgate cria a conta no workspace e grupo do convite ou num workspace novo (`workspace.created` na trilha); regras do grupo Administrador.
  - `server/storage.ts`: funções de grupos e permissões; criação de usuário em workspace existente ou novo numa transação. `server/seed.ts` cria os grupos iniciais.
  - Canônicos e roteiro: `API_CONTRACT.md` (estado, `groupId` opcional, `groupIds` não vazio, normalização), `MODELO_DADOS.md`, `migrations/README.md`, `docs/MIGRACAO_V2_PRODUCAO.md` (0004, conferência e plano B).
- **Check:** `npm test` 110 de 110 (23 novos em `tests/grupos-de-acesso.test.ts`, inclusive um teste que falha se surgir rota financeira sem permissão). Ensaio local com dados de teste: 0001 a 0004 duas vezes, contagens iguais, verificações em zero, `drizzle-kit push` "No changes detected", rollback e reaplicação OK; código em produção (`c1935b6`) e código novo sobre o banco migrado OK (detalhes em `TEST_LOG.md`).
- **Act:** Produção só recebe a `0004` numa janela com OK do Luan: backup, `0004` (sozinha, a pasta inteira é idempotente), `verificar_0004.sql`, depois o deploy. Auto Deploy segue desligado. Frontend da seção Acessos e esconder botões sem permissão: `DEV-447`. `DELETE /api/auth/me` (conta) continua fora.

## 2026-12-13 — Roteiro da janela v2.0.0 para todas as migrações pendentes (DEV-439)
- **Plan:** Pedido de ajuste: reensaiar sobre o `main` com DEV-436/437/438/441, aplicar na janela todas as migrações pendentes da pasta `migrations/` em ordem (para servir à `0003` da DEV-445 depois) e deixar explícita a ordem backup, migração, `ACCESS_TOKEN_SECRET` no Coolify, redeploy, verificação, com rollback de cada etapa. Produção segue na versão anterior com login funcionando, então o deploy do Coolify está manual.
- **Do:** `scripts/db/aplicar_migracoes.sh` (aplica todos os `NNNN_*.sql` em ordem, para no primeiro erro, exige `CONFIRMO_BANCO`, roda dentro do container). `docs/MIGRACAO_V2_PRODUCAO.md`: seção 0 genérica, janela em 5 etapas com o que fazer se cada uma falhar, tabela de rollback por etapa, plano B com o `0003_down` futuro. `migrations/README.md` (convenção: migração nova idempotente e com script de volta) e linha de execução do RUNBOOK atualizadas.
- **Check:** Reensaio OK sobre o `main` `04fd975` e testes do script novo (detalhes em `TEST_LOG.md`).
- **Act:** Deploy de produção só na etapa 4 da janela, depois de `MIGRACOES OK` e da variável salva; deploy automático desligado até a v2.0.0 terminar. A DEV-445 precisa trazer `rollback/0003_*_down.sql` e, se houver, um script de conferência próprio. Luan: repetir o ensaio com o backup real no `main` que for para produção.

## 2026-12-12 — Ensaio da migração v2.0.0, backup e rollback (DEV-439)
- **Plan:** Fase 1 da v2.0.0. Preparar backup e restauração do banco de produção, ensaiar a migração completa numa cópia, conferir contagens e a aplicação sobre a cópia, e escrever rollback e passo a passo para o Luan executar a `DEV-442`. Regra: agente não acessa produção; ensaio com dados de teste em Postgres local.
- **Do:** `docs/MIGRACAO_V2_PRODUCAO.md` (backup pelo container do Coolify, ensaio com a cópia real em Docker local, janela passo a passo, validação, rollback A e B). `scripts/db/ensaio/`: `dados_sinteticos_v1.sql`, `ensaio_migracao.sh` (só banco local) e `smoke_dados.mjs` (o que cada usuário vê, antes e depois). `migrations/rollback/` com os scripts de volta da `0001` e da `0002`. Links no RUNBOOK, INDEX e `migrations/README.md`; `.gitignore` sem dumps; `.gitattributes` com LF para `.sh`.
- **Check:** Ensaio completo OK (detalhes em `TEST_LOG.md`): contagens iguais, verificações em zero, schema igual ao Drizzle, os dois usuários veem os mesmos dados na v1 e na v2, rollback A e B testados. A `0002` veio da branch do PR #10, ainda aberto.
- **Act:** Achado: o código do `main` (desde o PR #11) não sobe sem a migração; não fazer Redeploy de produção antes da janela e conferir se o Coolify faz deploy automático. Luan: repetir o ensaio com o backup real, revisar o passo a passo e executar a `DEV-442`. Plano B do rollback fora da exceção do RUNBOOK: só com aprovação na hora. Migrações das Fases seguintes (`DEV-443`, `DEV-445`) entram no mesmo roteiro quando existirem.

## 2026-12-13 — Governança de acessos: bloqueio, edição, reset de senha, exclusão e trilha de auditoria (DEV-445)
- **Plan:** Fase 3 da v2.0.0. Contrato já escrito pela `DEV-434` em `API_CONTRACT.md` ("Acessos") e `MODELO_DADOS.md` (`audit_log`). A `DEV-443` (grupos e permissões) bloqueia esta no Linear e ainda está no backlog; para não parar, a parte que não depende de grupos entra agora e `access.manage` é uma ponte para o admin da plataforma (`isAdmin`). Convite por e-mail mantido como forma de criar usuário (proposto em 12/12, não contestado). Risco: o bloqueio por requisição custa uma leitura de `users` a mais em toda rota protegida.
- **Do:**
  - `shared/schema.ts` + `migrations/0003_audit_log.sql`: tabela `audit_log` (FKs `set null`, índice em `workspace_id`). SQL idempotente, nomes iguais aos do drizzle. Não executado em produção.
  - `server/auth.ts`: `requireAuth` lê o usuário uma vez por requisição (`req.authUser`): excluído → `401`, bloqueado → `403` "Acesso bloqueado. Fale com o administrador." (vale para cookie e Bearer). `requireAccessManage` (ponte até a `DEV-443`). `requireAdmin` saiu (sem uso).
  - `server/routes.ts`: login web e por token recusam bloqueado (`403`, só depois da senha certa) e atualizam `lastLoginAt`, como o redeem; refresh de bloqueado → `403` e revoga a família; `/auth/me` usa o usuário já lido; AuthUser ganha `status`. Rotas `/admin/*` escopadas ao workspace de quem chama (outro workspace → `404`): listar usuários (AdminUser sem `groupIds`), convites pendentes, convidar (com trilha), editar `name`/`email`/`role`/`isAdmin`, bloquear (status, sessões web e refresh tokens), desbloquear, reset de senha por e-mail, excluir, trilha paginada. Proteções: não se bloqueia, não se exclui, não tira o próprio admin, workspace não fica sem `owner`.
  - `server/storage.ts`: funções de membros do workspace, status, último login, convites pendentes e auditoria.
  - Canônicos: `API_CONTRACT.md` (estado da ponte, o que chega com a `DEV-443`, regras de bloqueio no login e no refresh), `MODELO_DADOS.md` e `migrations/README.md` (0003).
- **Check:** `npm test` em Postgres 16 local descartável: 87 de 87 (os 65 de antes, inclusive os 4 de bloqueio que falhavam no `main`, mais 22 novos em `tests/acessos-admin.test.ts`, com e-mail falso). Migração: banco com o schema do `main`, `0003` aplicada duas vezes (idempotente), `drizzle-kit push` "No changes detected". `tsc` server e client e `npm run build` OK.
- **Act:** Fica para a `DEV-443`: grupos e permissões (`groupIds`, `groupId` no convite, `newWorkspaceName`, rotas de grupos, regra do grupo Administrador) e trocar a ponte de `requireAccessManage` por `requirePermission("access.manage")`. `DELETE /api/auth/me` (conta) fora do escopo. A `0003` entra no roteiro de backup, ensaio e rollback da `DEV-439` e na execução da `DEV-442`; o código desta branch precisa dela em produção antes do deploy. Frontend da seção Acessos na `DEV-447`.

## 2026-12-12 — PWA no iPhone: manifest, ícones, tela cheia e área segura (DEV-441)
- **Plan:** Fase 4 da v2.0.0 (`P-DEV-9`), papel Frontend. Alvo em `UX_BLUEPRINT.md` (seção "PWA no iPhone"). Sem mudança no `server/` nem no contrato da API. A CSP atual (`default-src 'self'`, `script-src 'self'`) já cobre manifest e service worker do mesmo domínio. Fora do escopo: login persistente por token (`DEV-444`) e a dica discreta de instalação no login (opcional no blueprint).
- **Do:**
  - `client/public/manifest.webmanifest`: nome "Finança Familiar", nome curto "Finanças", `display: standalone`, `theme_color` `#2563eb` (= `--brand`, `221 83% 53%`), fundo `#f8fafc`, ícones 192, 512 (também `maskable`) e 180.
  - Ícones PNG em `client/public/icons/` (mesmo desenho do favicon, quadrado sem transparência), gerados por `scripts/pwa/gerar-icones.py` a partir de `scripts/pwa/icone.svg`.
  - `client/index.html`: `viewport-fit=cover`, `apple-touch-icon`, `apple-mobile-web-app-capable`, título "Finanças", status bar `default` (texto escuro legível sobre o fundo claro), link do manifest.
  - `client/public/sw.js` + `client/src/lib/registrarServiceWorker.ts` (só no build de produção): cache só de `/assets/*` e `/icons/*`; navegação sempre pela rede, com a casca salva só sem internet; `/api` nunca interceptado.
  - Área segura: utilitários `pt/pb/pl/pr-safe`, `pb-safe-12` e `p-safe-4` em `index.css`; aplicados na barra do topo mobile, gaveta/sidebar, fim do conteúdo, modal e telas de login/convite/senha.
  - `README.md`: passo a passo de instalação no iPhone. `UX_BLUEPRINT.md`: regra do service worker sem dados financeiros.
- **Check:** `npx tsc --noEmit -p tsconfig.json` sem erros; `npm run build` OK. Build servido localmente com a mesma CSP: manifest com `application/manifest+json`, ícones com tamanho certo, `sw.js` válido, nenhuma falha nos critérios de instalabilidade (checagem por script). Lighthouse não rodou: não há navegador no ambiente da nuvem, e o Lighthouse atual (12+) não tem mais a categoria PWA.
- **Act:** Teste real no iPhone fica com o Luan (passo a passo no PR). `DEV-444` (login persistente) segue bloqueada por esta.

## 2026-12-12 — Login por token: access curto, refresh rotativo e requireAuth com Bearer (DEV-436)
- **Plan:** Fase 2 da v2.0.0. Contrato já descrito pela `DEV-434` em `API_CONTRACT.md` ("Auth por token") e `MODELO_DADOS.md` (`refresh_tokens`). Risco principal: não quebrar o login por cookie do web. `DEV-435` corre em paralelo e também mexe em `shared/schema.ts`; mudança no schema limitada à tabela nova.
- **Do:**
  - `shared/schema.ts`: tabela `refresh_tokens` (hash sha-256 único, `familyId`, `deviceName`, `expiresAt`, `lastUsedAt`, `revokedAt`), índices em `userId` e `familyId`, cascade ao excluir usuário.
  - `migrations/0002_refresh_tokens.sql`: SQL versionado e idempotente, nomes iguais aos do drizzle. Não executado em produção.
  - `server/accessTokens.ts`: access token JWT HS256 de 15 min com `crypto` (sem dependência nova). Segredo `ACCESS_TOKEN_SECRET` (mín. 32 caracteres) ou, na falta, derivado do `SESSION_SECRET`.
  - `server/refreshTokens.ts`: emissão, rotação atômica (uma requisição concorrente vence), reuso revoga a família, logout idempotente, revogação por usuário.
  - `server/auth.ts`: `requireAuth`/`requireAdmin` aceitam sessão ou `Authorization: Bearer` e expõem `req.userId`; com `Authorization`, só o Bearer vale.
  - `server/routes.ts`: `POST /api/auth/mobile/login|refresh|logout` (login com o mesmo rate limit do web); `/auth/me` aceita Bearer; leituras de `req.session.userId` migradas para `req.userId`; reset de senha revoga refresh tokens.
  - Canônicos: `API_CONTRACT.md` (precedência do Bearer, concorrência, logout idempotente, `no-store`, campos atuais de `user`), `MODELO_DADOS.md` (índices e script), `RUNBOOK.md` (nome do segredo).
- **Check:** `scripts/tests/auth-token-e2e.mjs` com 50 verificações em Postgres 16 local e descartável: web por cookie sem mudança, TokenPair, Bearer em rota comum e admin, token adulterado/expirado/de outro segredo recusado, rotação, reuso revoga a família sem afetar outro dispositivo, corrida de refresh, logout, refresh expirado, reset de senha e exclusão de usuário revogam, rate limit. `drizzle-kit push` sobre o banco com o SQL aplicado: "No changes detected". `tsc` server e client e `npm run build` OK.
- **Act:** Pendências: definir `ACCESS_TOKEN_SECRET` no Coolify antes do deploy; aplicar o SQL em produção só na execução da migração (`DEV-439`/`DEV-442`, pelo Luan). Quando a `DEV-435` entrar: `mobile/login` também atualiza `lastLoginAt` e recusa usuário `blocked`; bloqueio revoga refresh tokens (`revokeAllRefreshTokensForUser`). `DEV-444`: cliente serializa o refresh.

## 2026-12-12 — Testes de isolamento entre workspaces (DEV-438)
- **Plan:** Fase 1 da v2.0.0. `npm test` com vitest + supertest que falha se alguma rota financeira vazar dado entre workspaces, mais os testes de usuário bloqueado. Base: `API_CONTRACT.md` ("Autenticacao, escopo e permissoes": outro workspace → 404, referência cruzada → 400, `workspaceId` do corpo ignorado, bloqueado → 403 em rota protegida e no login). O escopo por workspace em si é da `DEV-437`; o bloqueio pela rota de admin é da `DEV-445`.
- **Do:** `vitest` e `supertest` como devDependencies; scripts `npm test` e `npm run test:watch`. App Express extraído para `server/app.ts` (sem `listen`), `server/index.ts` só sobe a porta. Banco de teste isolado via `TEST_DATABASE_URL` com guardas (nome com `test`, nunca `NODE_ENV=production`, nunca igual a `DATABASE_URL`/`REPLIT_DB_URL`); schema recriado por `drizzle-kit push` só no banco de teste. Cenário com workspace A (dois usuários, o casal) e workspace B; dados de A gravados direto no banco. Testes por rota: B não lista, não edita, não apaga (404 e banco intacto), não lê aportes, não aporta, não gera lançamentos da recorrência de A, resumos mensal/anual de B zerados, referências cruzadas → 400, criação de A fica no workspace A mesmo com `workspaceId` de B no corpo. Teste de cobertura lê `routes.ts` e falha se surgir rota financeira sem teste. `docs/USAGE.md` seção 17.
- **Check:** Em Postgres 16 local descartável: 65 testes, 13 passam (controles: o casal vê os mesmos dados, A vê os próprios valores, 401 sem sessão, cobertura de rotas, A2 não é afetado pelo bloqueio de A, desbloqueio) e 52 falham, como esperado no `main` atual: as consultas não filtram por workspace, a criação via API recusa (500) com mais de um workspace (ponte da DEV-435) e o status `blocked` ainda não é verificado. `tsc` (server e client) e `npm run build` sem erros; `node dist/server.js` sobe e responde.
- **Act:** Os testes de isolamento ficam verdes com a `DEV-437`; os de bloqueio com a verificação de `status` por requisição e no login (`DEV-437`/`DEV-445`). Quando a `DEV-436` (Bearer) entrar, acrescentar o caso de access token de usuário bloqueado. Verde aqui é pré-requisito da migração em produção (RUNBOOK, `DEV-439`/`DEV-442`).

## 2026-12-12 — Gráfico de evolução do ano no Panorama Anual (DEV-433)
- **Plan:** Gráfico simples abaixo da tabela do Panorama Anual com entradas, saídas e saldo por mês, usando `getAnnualSummary` (sem mudança de API). Blueprint atualizado antes do código.
- **Do:** `client/src/components/GraficoAnual.tsx` (SVG próprio, sem biblioteca nova; cores só por token; saídas hachuradas; saldo em linha; `role="img"` + `aria-label` com melhor/pior mês; estado vazio; sem animação e sem interação) e uso em `AnnualView.tsx`. `UX_BLUEPRINT.md`: seção do Panorama Anual descreve o gráfico.
- **Check:** `tsc` e `npm run build` sem erros. Contraste contra fundo branco: entradas 6,0:1, saídas 5,8:1, saldo 17,9:1, rótulos 6,6:1. SVG renderizado em 952px (área do card em 1280px) e 318px (área do card em 390px) sem elementos fora da área; ano zerado mostra o texto de estado vazio. Screenshots de página não foram feitos: o ambiente de nuvem não tem navegador para o Playwright.
- **Act:** Tirar os screenshots antes/depois em 1280px e 390px localmente antes do merge.

## 2026-12-12 — Canônicos da v2.0.0: multiusuário, auth por token, permissões e seção Acessos (DEV-434)
- **Plan:** Fase 0 da release v2.0.0 (projeto `P-DEV-9`, milestone "v2.0.0 — multiusuário e PWA"). Doc canônico antes do código; destrava `DEV-435`, `DEV-436` e `DEV-441`. Decisões do Luan em 12/12: dados atuais compartilhados num workspace "Família"; só grupos de acesso e permissões (regras financeiras fora); cadastro só pela seção Acessos, gerida por admin; PWA agora, app Expo adiado; migração em produção autorizada com backup e ensaio, executada pelo Luan.
- **Do:** Só documentação, nenhum código.
  - `CONTEXT.md`: produto multiusuário por workspace, cadastro fechado, PWA como forma de uso no iPhone, app nativo adiado.
  - `MODELO_DADOS.md`: `workspaces`, `workspace_members`, `workspaceId` nas tabelas financeiras, `users.status`/`lastLoginAt`, `access_groups` e permissões, `refresh_tokens`, `audit_log`; catálogo de permissões, grupos iniciais (Administrador, Membro, Leitor), regras de isolamento, rotação de refresh e ordem da migração.
  - `API_CONTRACT.md`: escopo por workspace e permissões em todas as rotas; sessão web documentada; `/api/auth/mobile/login|refresh|logout`; `DELETE /api/auth/me`; rotas de Acessos em `/api/admin/*` (usuários, convites, bloqueio, reset, grupos, auditoria).
  - `UX_BLUEPRINT.md`: comportamento por permissão, seção Acessos (Usuários, Grupos e permissões, Auditoria), Minha conta, login por convite e PWA.
  - `RUNBOOK.md` e `RULES.md`: exceção única e documentada para a migração v2.0.0 (backup, ensaio em cópia, SQL versionado, execução pelo Luan) e regras de multiusuário.
- **Check:** Revisão cruzada dos seis canônicos (nomes de tabelas, permissões, códigos de erro e rotas batem entre si). Rotas e tabelas existentes conferidas em `server/routes.ts`, `server/auth.ts` e `shared/schema.ts`. Nada executado em banco.
- **Act:** Pontos para o Luan confirmar no PR: exceção do RUNBOOK cobrindo também grupos e `audit_log` (Fase 3); papel `owner` em `workspace_members` só para posse (permissões vêm dos grupos); criação de workspace novo só pelo admin da plataforma, ao convidar; usuário atual sem `isAdmin` entra no grupo Membro. Depois do merge, liberar `DEV-435`, `DEV-436` e `DEV-441`.

## 2026-12-12 — Próxima rodada: Panorama Anual e validação do `db:seed`
- **Plan:** Fechar os pontos abertos do ciclo P-DEV-9. Decisões do Luan: manter Recorrências enxuta; abrir o gráfico do Panorama Anual como issue; validar `db:seed` em banco descartável (nunca em produção).
- **Do:** Issue `DEV-433` criada no P-DEV-9 (Backlog) para o gráfico de evolução do ano, sem mudança de API. `db:seed` rodado em Postgres 16 local e descartável (`seedtest`, `db:push` antes), sem tocar em produção.
- **Check:** 1ª execução criou 10 categorias, 5 métodos e 18 transações. 2ª execução pulou ("Banco já possui dados"), sem duplicar. Com uma constraint forçando falha nas transações, o banco ficou com 0 categorias e 0 métodos (rollback de tudo ou nada confirmado). Nenhuma correção necessária no `seed.ts`.
- **Act:** Implementar `DEV-433` quando priorizado. Falta o Redeploy para o título do PR #4 valer em produção.

## 2026-12-12 — Fechamento do ciclo P-DEV-9
- **Plan:** Encerrar o projeto: validar produção, concluir as issues e guardar o relatório da auditoria no repositório.
- **Do:** Deploy do PR #3 no Coolify pelo Luan; PR #4 corrige o título da aba no login. As 22 issues foram movidas para Concluído. Relatório reconstruído em `docs/auditoria/AUDITORIA_FRONTEND_2026-12-11.md` a partir das notas das issues (o original não foi recuperado).
- **Check:** Produção com os cabeçalhos novos, `robots.txt`, `favicon.svg`, login sem erro de CSP e fonte local (curl e Playwright).
- **Act:** Decidir o gráfico do Panorama Anual; validar `db:seed` em banco descartável; novo Redeploy para o título do PR #4 valer em produção.

## 2026-12-12 — Execução das 22 issues do P-DEV-9 (DEV-411..432)
- **Plan:** Resolver todas as issues do projeto P-DEV-9. Doc canônico primeiro (`CONTEXT.md`, `UX_BLUEPRINT.md`), depois código.
- **Do:**
  - Docs (`DEV-411`, `DEV-428`): mobile no escopo, cor de marca `--brand`, paleta AA, datas `dd/mm/aaaa`, motion, modal único, blueprint alinhado ao código (Recorrências enxuta, Anual só tabela, item Usuários, grupo no modal).
  - Tokens e CSS (`DEV-412`, `DEV-413`, `DEV-425`, `DEV-426`): `.focus-ring` só em `:focus-visible`; `success`, `destructive`, `warning`, `muted-foreground` e `sidebar-muted` escurecidos (≥ 4,5:1); Inter self-host (`@fontsource-variable/inter`); `prefers-reduced-motion`; `surface-card-hover` removido.
  - Telas: Lançamentos com data `dd/mm/aaaa`, ordenação por data, selo de status e sem riscado (`DEV-414`, `DEV-415`); Dashboard marca vencidos e conta pendentes reais (`DEV-416`); login e telas públicas com `<main>`, `autocomplete`, `role="alert"` (`DEV-417`); favicon, `noindex`, meta description, título por rota e `robots.txt` (`DEV-418`).
  - Acessibilidade e mobile (`DEV-419`..`DEV-422`): `Header.tsx` e `MenuLateral.tsx` removidos; `Modal` único para os 11 diálogos; skip link como primeiro foco; `scope` nos `th`; `aria-label` nos ícones; sidebar em gaveta abaixo de 768px; sem overflow horizontal em 390px nas 9 telas.
  - Design system e identidade (`DEV-423`, `DEV-424`, `DEV-427`): `Botao`, `Campo`, `Select`, `Selo`, `Tabela`, `Modal`, `Logo`; classes `.btn*` e `.campo`; cor estável por categoria; Anual com semântica de cor consistente; cartões de método sem gradiente.
  - Backend/Infra (`DEV-429`..`DEV-432`): rate limit já corrigido (PR #2); `seed.ts` usa `type`/`isCard` e roda em transação; cabeçalhos de segurança (CSP, HSTS em produção, `nosniff`, `X-Frame-Options`), sem `x-powered-by` e CORS só em dev; mensagens da API acentuadas.
- **Check:** `tsc` do client e do server sem erros; `npm run build` OK; Playwright com API mockada: 0 erros de console, sem overflow horizontal em 390px e 1280px, primeiro Tab no skip link, modal com `role="dialog"`, foco preso e Esc fecha; servidor em modo produção devolve os cabeçalhos novos e nenhum CORS para origem externa.
- **Act:** Não rodei `db:seed` (apenas revisão de código; nunca em produção). Falta validar em produção após o deploy: cabeçalhos via `curl -I`, CSP sem bloqueios no console e fonte local carregando. Rotas inexistentes ainda respondem 200 com a SPA (anotado no RUNBOOK).

## 2026-12-12 — Auditoria de front-end e UX: projeto e issues no Linear (P-DEV-9)
- **Plan:** Transformar os achados da auditoria de front-end de 2026-12-11 (HEAD `984924f`) em um projeto no Linear, com uma issue por tarefa técnica. Decisões do dono do produto: mobile entra no escopo; o azul atual (`221 83% 53%`) permanece como cor de marca, nomeado nos tokens. Doc canônico primeiro (`CONTEXT.md`, `UX_BLUEPRINT.md`, `RULES.md`).
- **Do:**
  - Linear: projeto **Finança Familiar — Auditoria Front-end e UX (2026-12)** (`P-DEV-9`, time Dev-luan).
  - Onda 0, Governança: `DEV-411` (bloqueia mobile, contraste, data, status, skip link, identidade, motion e alinhamento do blueprint).
  - Onda 1, Quick wins: `DEV-412` foco visível, `DEV-413` contraste AA, `DEV-414` data e ordenação, `DEV-415` status textual, `DEV-416` vencidos no Dashboard, `DEV-417` login e telas públicas, `DEV-418` favicon e meta, `DEV-419` código morto e layout.
  - Onda 2, Acessibilidade e mobile: `DEV-420` modal acessível, `DEV-421` teclado e skip link, `DEV-422` responsividade mobile.
  - Onda 3, Design system e identidade: `DEV-423` componentes base, `DEV-424` identidade, `DEV-425` self-host da Inter, `DEV-426` motion, `DEV-427` cores do donut e do Anual, `DEV-428` blueprint × código.
  - Fora do papel Frontend: `DEV-429` rate limit de login, `DEV-430` `db:seed`, `DEV-431` cabeçalhos de segurança, `DEV-432` acentuação das mensagens da API.
- **Check:** 22 issues no projeto, uma por tarefa do plano priorizado (itens 1–17, Onda 0 e 4 itens de Backend/Infra). Nenhuma alteração em `server/`, no contrato de API ou em produção.
- **Act:** Atualizar `CONTEXT.md` e `UX_BLUEPRINT.md` (`DEV-411`) antes do código de mobile, identidade e motion. Itens 1, 2, 6, 7 e 8 não dependem de doc e podem sair no primeiro PR de Frontend. O relatório `AUDITORIA_FRONTEND_2026-12-11.md` ficou só no scratchpad da sessão de auditoria; os achados F1–F17 estão nas notas de cada issue.

## 2026-12-12 — Rate limit de login nao conta sucessos
- **Plan:** Falha de login em producao reportada pela auditoria (screenshot nao disponivel; causa nao confirmada). Hipotese: limite de 5 logins/15 min por IP bloqueia quem compartilha IP.
- **Do:** `server/routes.ts`: `skipSuccessfulRequests: true` no `loginRateLimit`. Senhas erradas continuam limitadas a 5 por 15 min.
- **Check:** Revisao de codigo; sem reproducao em producao.
- **Act:** Se a falha persistir, checar `Set-Cookie` em `POST /api/auth/login` (proxy/`trust proxy`/HTTPS).

## 2026-04-16 — Leitura rápida no Dashboard e Lançamentos (DEV-222, DEV-223)
- **Plan:** Registrar projeto/escopo no Linear antes da execução, atualizar docs canônicos e implementar melhoria de leitura operacional sem alterar API.
- **Do:**
  - Linear: criado projeto **Leitura rápida: Dashboard e Transações** e issues `DEV-222` (Dashboard) e `DEV-223` (Lançamentos), ambas em **Em Andamento**.
  - Docs: atualizado `docs/canonicos/UX_BLUEPRINT.md` com cards Dashboard: Entradas, Saídas, Já Pago, Falta Pagar; barra de resumo em Lançamentos (posição e fórmulas Total Geral/Total Pago).
  - Frontend:
    - `client/src/pages/Dashboard.tsx`: cards Saldo Real/Saldo Projetado substituídos por Já Pago/Falta Pagar.
    - `client/src/pages/Transactions.tsx`: barra de totais adicionada abaixo dos chips, baseada na lista filtrada visível.
- **Check:**
  - Build OK: `npm run build`.
  - Validação visual Playwright em `/` e `/transactions` confirmou novos cards e nova barra.
  - Limitação ambiente local: API com `ECONNREFUSED ::1:5433`, impede validação com massa real de dados.
- **Act:**
  - Registro de testes atualizado em `docs/logs/TEST_LOG.md`.
  - Próximo passo: validar em ambiente com banco ativo para confirmar recálculo com dados reais e finalizar issues no Linear.

## 2026-03-15 — Deploy producao (Coolify Hostinger) (DEV-166)
- **Plan:** Disparar deploy em producao via Coolify respeitando guardrail de dados (sem comandos de escrita de banco).
- **Do:** Deploy acionado no Coolify para `proj-financa-v1` (build pack Dockerfile) sem executar `db:push`/`db:seed`/backfill.
- **Check:** Smoke HTTP/HTTPS do dominio + validacao `/api` retornando `404` imediato (sem timeout).
- **Act:** Runbook atualizado com fallback de deploy via API do Coolify; issue encerrada no Linear.

## 2026-03-14 — Migracao visual Layout 3.0 (Tailwind + novo layout global) (DEV-162)
- **Plan:** Replicar layout visual do repo de referencia (sidebar recolhivel, content header, surface cards, tabelas e modais) mantendo regras de negocio e contrato da API.
- **Do:** (em andamento)
  - Docs: `docs/canonicos/UX_BLUEPRINT.md` atualizado para Layout 3.0, nova tela de Categorias e ajustes de Metodos de Pagamento/Lancamentos.
  - Frontend: migracao para Tailwind + tokens visuais e refatoracao de layout/telas para fidelidade aos prints.
- **Check:** Validacao visual por screenshots Playwright (Layout 3.0) + smoke dos CRUDs (sem mudancas de endpoints).
- **Act:** Registrar divergencias restantes e criar follow-ups no Linear se houver gaps de contrato/dados (ex: limites de cartao).

## 2026-01-27 — CRUD Reserva de Emergencia
- **Plan:** Escopo definido para adicionar operacoes editar/excluir na Reserva de Emergencia, seguindo padrao existente em Goals e Investments.
- **Do:**
  - Backend: metodos updateReserve/deleteReserve em `server/storage.ts`.
  - Backend: rotas PATCH/DELETE `/reserve/:id` em `server/routes.ts`.
  - API Client: metodos updateReserve/deleteReserve em `client/src/lib/api.ts`.
  - Frontend: modal de edicao, botoes editar/excluir, confirmacao de exclusao em `client/src/pages/Investments.tsx`.
- **Check:** Revisao aprovada pelo Architect; implementacao segue padroes existentes.
- **Act:** Documentacao atualizada, aplicacao publicada (commit 3c0ec9f2).
- **Pendencias:** Validar regra de limite de 1 reserva na UI (observacao do Architect).

## 2026-01-30 — Recorrencias mensais (parcelamentos e fixos)
- **Plan:** Definir modelo de recorrencia e estrategia incremental sem quebra.
- **Do:**
  - Modelo: `recurrences` + `transactions.recurrenceId` (DBML/SQL/Drizzle).
  - Backend: CRUD de recorrencias e endpoint de geracao mensal.
  - Rotina idempotente de geracao com ajuste de dia do mes.
  - Validacoes de negocio para `group/type/status` e `installmentTotal`.
  - Backfill manual para parcelamentos legados.
- **Check:** Testes manuais de criacao, geracao, idempotencia e pausa.
- **Act:** Documentacao atualizada em `docs/canonicos/MODELO_DADOS.md`, `docs/canonicos/API_CONTRACT.md` e `docs/USAGE.md`.

## 2026-01-31 — Reorganizacao de documentacao (Diataxis)
- **Plan:** Separar uso, referencia e historico para reduzir contexto dos agentes.
- **Do:**
  - Criado `docs/INDEX.md` com mapa de documentacao e leituras minimas.
  - Criado `docs/logs/TEST_LOG.md` para historico de testes.
  - Criado `docs/logs/PDCA_LOG.md` para historico PDCA.
  - Movidos arquivos PT-BR de referencia para `docs/REFERENCIAS_PT_BR/`.
- **Check:** Alinhamento entre `docs/`, `AGENTS.md` e `replit.md`.
- **Act:** `replit.md` e `docs/USAGE.md` atualizados com ponteiros para os logs.

## 2026-02-05 — Deploy VM Oracle Free (acesso externo + nginx)
- **Plan:** Diagnosticar porque Node/Express nao ficava acessivel fora do localhost e padronizar deploy (nginx + systemd + firewall).
- **Do:**
  - Diagnostico: Node em `0.0.0.0:3001`, Nginx em `:80`, mas `iptables` rejeitava conexoes novas exceto `22`.
  - Infra: liberado `80/443` no `iptables` antes do `REJECT` e persistido com `netfilter-persistent` (normalizado com `iptables-restore` a partir de `/etc/iptables/rules.v4`).
  - Backend: corrigido catch-all em `server/index.ts` para nao pendurar `/api` (chama `next()` quando path inicia com `/api`).
  - Deploy: rebuild `npm run build` e restart do servico `proj-financa` na VM.
- **Check:** Externo: `http://137.131.233.220/` retorna `200` e `http://137.131.233.220/api/` retorna `404` imediato (sem timeout).
- **Act:** Runbook atualizado em `docs/canonicos/RUNBOOK.md` com checklist de deploy (nginx/systemd/firewall/ingress OCI).

## 2026-02-14 — Migracao de deploy para Coolify (Hostinger VPS)
- **Plan:** Migrar fluxo de deploy manual em VM Oracle para deploy automatico no Coolify em nova VPS (`31.97.240.105`) e ajustar documentacao operacional.
- **Do:**
  - Configurado app no Coolify via MCP (`build_pack=dockerfile`, app `proj-financa-v1`).
  - Criado PostgreSQL no Coolify para projeto (`db-proj-financa-v1`) e obtido `internal_db_url`.
  - Adicionado `Dockerfile` e `.dockerignore` no repositorio para build do Coolify.
  - Ajustado `Dockerfile` para `npm ci --include=dev` e start padrao `node dist/server.js`.
  - Atualizados `docs/canonicos/RUNBOOK.md`, `docs/USAGE.md` e `replit.md` para novo fluxo (Coolify + DNS Hostinger manual).
- **Check:** Deploy via MCP executado; build inicial falhou por ausencia de `Dockerfile` no commit remoto anterior (diagnostico registrado nos logs do deployment no Coolify).
- **Act:** Publicar novo commit no GitHub e redeployar app no Coolify com `DATABASE_URL` apontando para Postgres criado.

## 2026-02-06 — CRUD de Categorias (Lancamentos)
- **Plan:** Habilitar criar/editar/excluir categorias diretamente na tela de Lancamentos, alinhando contrato e UX antes do codigo.
- **Do:**
  - Docs: atualizado `docs/canonicos/API_CONTRACT.md` com POST/PATCH/DELETE `/api/categories` e erros `400/404/409`.
  - Docs: atualizado `docs/canonicos/UX_BLUEPRINT.md` com formulario inline de categoria e confirmacao inline de exclusao (sem modal).
  - Backend: validacoes para categorias (name/kind/monthlyBudgetCents) e bloqueio de exclusao com `409` quando categoria em uso por `transactions` ou `recurrences` (`server/storage.ts` + `server/index.ts`).
  - Frontend: UI em `client/src/pages/Transactions.tsx` com botao "+ Nova categoria", edicao e exclusao inline; recarrega lista e seleciona categoria criada no filtro.
- **Check:** Fluxo completo testado manualmente (criar/editar/excluir + erro de exclusao por uso).
- **Act:** Registro de testes atualizado em `docs/logs/TEST_LOG.md`.

## 2026-02-06 — Refinamento de UI (planilha mensal viva)
- **Plan:** Melhorar legibilidade e consistencia visual do front, sem alterar comportamentos fora do `docs/canonicos/UX_BLUEPRINT.md` (desktop-first, sem animacoes).
- **Do:**
  - Frontend: definido sistema de tokens (papel/tinta/caneta azul) e padrao de componentes (cartao, botoes, formularios, tabelas) em `client/src/index.css`.
  - Frontend: unificado cabecalhos de pagina e seletor de mes/ano (`barra-topo`, `seletor-mes`) e destaque do Saldo como elemento principal na visao do mes (`client/src/pages/Dashboard.tsx`).
  - Frontend: corrigidos estilos ausentes usados em telas (ex: `btn-primary`, `btn-danger`, `form-group`) e padronizado layout do Header (`client/src/components/Header.tsx`).
- **Check:** `npm run build` executado com sucesso.
- **Act:** Registro de testes atualizado em `docs/logs/TEST_LOG.md`.

## 2026-02-06 — Performance do Front (code-splitting + tabelas)
- **Plan:** Reduzir bundle inicial e melhorar performance percebida em navegacao (sem mudar regras/fluxos de UX).
- **Do:**
  - Frontend: code-splitting por rota com `React.lazy` + `Suspense` (`client/src/App.tsx`).
  - Frontend: header sticky e cabecalho de tabelas fixo em areas com scroll (`client/src/index.css`, `client/src/pages/Transactions.tsx`, `client/src/pages/Recurrences.tsx`).
  - Frontend: otimizacao de render em tabela de Lancamentos (mapas `id->nome` via `useMemo`) (`client/src/pages/Transactions.tsx`).

## 2026-03-13 — Redesign de Navegacao (menu lateral)
- **Plan:** Simplificar navegacao do front-end reduzindo carga cognitiva e agrupando telas em menu lateral (desktop-first, sem animacoes), mantendo rotas e comportamentos existentes.
- **Do:**
  - Docs: adicionado layout de navegacao global e mapa de grupos em `docs/canonicos/UX_BLUEPRINT.md`.
  - Docs: alinhado design system de UI com novo menu lateral em `.interface-design/system.md`.
  - Frontend: header simplificado (sem abas no topo) em `client/src/components/Header.tsx`.
  - Frontend: menu lateral com grupos (Visao/Operacao/Planejamento/Cadastros) em `client/src/components/MenuLateral.tsx`.
  - Frontend: layout em grid (sidebar + conteudo) e estilos do menu em `client/src/index.css` e `client/src/App.tsx`.
  - Frontend: menu lateral sticky (permanece visivel ao rolar) em `client/src/index.css`.
  - Frontend: padronizacao do topo de pagina com `.barra-topo` (ex: Recorrencias e Investimentos) em `client/src/pages/Recurrences.tsx` e `client/src/pages/Investments.tsx`.
  - Frontend: a11y com skip link ("Pular para o conteudo") no header em `client/src/components/Header.tsx` e alvo no `main` em `client/src/App.tsx`.
  - Frontend: destaque discreto do grupo ativo no menu lateral em `client/src/components/MenuLateral.tsx` e `client/src/index.css`.
  - Frontend: padronizacao de labels PT-BR (acentos) no menu e titulos em `client/src/components/MenuLateral.tsx`, `client/src/components/Header.tsx` e paginas principais.
  - Frontend: padronizacao de labels em formularios/tabelas (ex: Descrição, Saída, Método, Mês) em `client/src/components/ModalLancamento.tsx`, `client/src/pages/Transactions.tsx`, `client/src/pages/Recurrences.tsx`, `client/src/pages/PaymentMethods.tsx` e `client/src/pages/Dashboard.tsx`.
- **Check:** `npm run build` OK.
- **Act:** Projeto e issues registrados no Linear (DEV-152, DEV-153, DEV-154).
- **Check:** `npm run build` OK; output em chunks por pagina.
- **Act:** Registro de testes atualizado em `docs/logs/TEST_LOG.md`.

## 2026-03-13 — DEV-154: Erro de API em dev (mensagem vazia)
- **Plan:** Corrigir erro recorrente em dev onde API retornava `500` com mensagem genérica (sem indicar causa), bloqueando validação via Playwright.
- **Do:**
  - Backend: aprimorado `server/index.ts` para extrair mensagem útil em erros sem `message` (ex: `AggregateError` de conexão) e logar detalhes em stderr.
  - Operação local: criado Postgres descartável via Docker em `localhost:5433` e aplicado schema com `npm run db:push` para viabilizar testes.
- **Check:**
  - `GET /api/categories` quando DB indisponível retorna erro explícito (ex: `connect ECONNREFUSED ::1:5433`), evitando "Internal Server Error" sem causa.
  - CRUDs prioritários validados via Playwright (evidências em `artifacts/playwright/dev-154-20260313/`).
- **Act:**
  - Registro de testes atualizado em `docs/logs/TEST_LOG.md`.
  - Comentário adicionado no Linear (DEV-154) com diagnóstico e evidências.

## 2026-02-13 — Controle de Pagamento (Lancamentos Mensais)
- **Plan:** Adicionar controle de pagamento em lancamentos (`transactions`) do tipo `exit`, com toggle otimista na UI e ajustes de saldo (Real vs Projetado), sem tocar recorrencias.
- **Do:**
  - Docs: atualizados `docs/canonicos/MODELO_DADOS.md`, `docs/canonicos/API_CONTRACT.md`, `docs/canonicos/UX_BLUEPRINT.md`.
  - Modelo: adicionados `transactions.isPaid` e `transactions.paidAt` em `shared/schema.ts`.
  - Backend: regras de pagamento em `server/storage.ts` (somente `exit` pode ser pago; auto-limpa ao virar `entry`) e `getMonthSummary` ampliado com `paidExitsCents` e `realBalanceCents`.
  - Frontend: nova coluna "Pago" em `client/src/pages/Transactions.tsx` com checkbox apenas para `exit`, update otimista e feedback visual discreto.
  - Frontend: Dashboard (`client/src/pages/Dashboard.tsx`) com card "Valor Pago" e Saldo Real como principal, Saldo Projetado como secundario.
  - Estrutura: criado `client/src/model/transacao.ts` (model) e `client/src/service/transacoes.service.ts` (service).
- **Check:**
  - Build: `npm run build` OK (local e na VM).
  - DB: `npm run db:push` OK na VM Oracle (adicionadas colunas em `transactions`).
  - API: cenarios de toggle e regras validados (exit paga/despaga, entry bloqueado, auto-limpeza ao virar entry) e `MonthSummary` com `paidExitsCents` + `realBalanceCents`.
  - Externo: `http://137.131.233.220/` e `http://137.131.233.220/api/months/2026-02/summary` retornando `200`.
- **Act:**
  - Registro de testes atualizado em `docs/logs/TEST_LOG.md` com evidencias da validacao.
  - Deploy aplicado na VM Oracle (`proj-financa-v1`) com `npm run build` e restart do `proj-financa.service`.

## 2026-02-16 — Sincronizacao GitHub x Producao (Coolify)
- **Plan:** Publicar alteracao pendente no repositorio e garantir ambiente de producao no Coolify alinhado ao mesmo commit do `main`.
- **Do:**
  - Commit e push executados no `main` com alteracao de documentacao em `docs/canonicos/UX_BLUEPRINT.md`.
  - Redeploy da aplicacao no Coolify acionado para recurso `proj-financa-v1` (ambiente `production`).
  - Validacao do container em producao com `SOURCE_COMMIT` igual ao commit do `origin/main`.
- **Check:**
  - `HEAD` local e `origin/main` alinhados em `f14c6fc6bbde2c2a7a9c6f36b18f12cea7f107f7`.
  - Aplicacao em producao executando imagem/tag do mesmo commit.
  - Health check externo de `https://meucontrole.cloud` retornando `HTTP 200`.
- **Act:**
  - Registro de rastreabilidade atualizado no `docs/logs/PDCA_LOG.md`.

## 2026-02-18 — Recorrencias: endDate obrigatorio para parcelado
- **Plan:** Ajustar regra de negocio de recorrencias para exigir `endDate` quando `group = installment`, com alinhamento de docs canonicos antes do codigo.
- **Do:**
  - Docs: atualizados `docs/canonicos/UX_BLUEPRINT.md`, `docs/canonicos/API_CONTRACT.md` e `docs/canonicos/MODELO_DADOS.md`.
  - Backend: validacao adicionada em `server/storage.ts` (`assertRecurrenceRules`) para exigir `endDate` em parcelamento.
  - Frontend: validacao no formulario de recorrencias e ajuste do rotulo de "Data fim" em `client/src/pages/Recurrences.tsx` (remove "(opcional)" quando `group=installment`).
  - How-to: exemplo de recorrencia parcelada ajustado em `docs/USAGE.md` com `endDate` preenchida.
- **Check:** `npm run build` executado com sucesso.
- **Act:** issue `DEV-92` criada no Linear para rastreio da feature.

## 2026-02-18 — Deploy da regra de parcelado com data fim obrigatoria
- **Plan:** Publicar alteracoes da feature em `main` e validar disponibilidade do ambiente em producao.
- **Do:**
  - Commit: `feat(recurrencias): exigir data fim em parcelado`.
  - Push: `origin/main` atualizado para `6d1cecd97564b7e4875537e6a58274002ef11011`.
  - MCP do Coolify indisponivel nesta sessao; fallback operacional via push no `main` + validacao externa por HTTP.
- **Check:**
  - `https://meucontrole.cloud/` -> `200 OK`.
  - `https://meucontrole.cloud/api/recurrences` -> `200 OK`.
  - URL provisoria `sslip.io` retornando `404` (sem impacto no dominio oficial).
- **Act:**
  - Registro de deploy e validacao consolidado em `docs/logs/TEST_LOG.md`.

## 2026-02-19 — Guardrail de deploy para banco de producao
- **Plan:** Evitar repeticao de incidente de sobrescrita de dados, criando regra canonica de bloqueio de alteracao no banco de producao.
- **Do:**
  - Atualizado `docs/canonicos/RULES.md` com regra obrigatoria de seguranca de dados em deploy.
  - Atualizado `docs/canonicos/RUNBOOK.md` com guardrail pre-deploy e lista de comandos proibidos em producao.
  - Atualizado `docs/USAGE.md` removendo orientacao de escrita em banco de producao e adicionando lista de comandos proibidos.
- **Check:** Revisao documental cruzada entre `RULES`, `RUNBOOK` e `USAGE` para consistencia de regra.
- **Act:** Issue `DEV-93` criada no Linear para rastreio e historico.

## 2026-02-19 — Bugfix recorrencias: auto-geracao no update (DEV-94)
- **Plan:** Corrigir falha de regra no CRUD de recorrencias onde auto-geracao ocorria no create, mas nao no update.
- **Do:**
  - Docs canonicos atualizados para refletir geracao automatica no CRUD:
    - `docs/canonicos/API_CONTRACT.md`
    - `docs/canonicos/MODELO_DADOS.md`
    - `docs/canonicos/UX_BLUEPRINT.md`
  - Backend ajustado em `server/storage.ts`:
    - criado helper `runAutoGenerationForRecurrence`.
    - `createRecurrence` reutiliza o helper.
    - `updateRecurrence` agora tambem dispara auto-geracao conforme regras.
- **Check:**
  - `npm run build` OK.
  - Cenario validado na API local: recorrencia editada de `installment` para `fixed` passou de 2 para 24 transacoes no range esperado.
- **Act:** Issue `DEV-94` atualizada no Linear com evidencias do bugfix.

## 2026-03-13 — Skill de teste visual CRUD + contrato com Playwright (DEV-150)
- **Plan:** Criar skill reutilizavel para validar CRUDs do `proj-financa-v1` via navegador real, comparando UI e rede com `docs/canonicos/UX_BLUEPRINT.md` e `docs/canonicos/API_CONTRACT.md`.
- **Do:**
  - Criado skill global `playwright-crud-visual-contrato` em `C:\Users\luanp\.codex\skills\playwright-crud-visual-contrato`.
  - Estruturado `SKILL.md` com fluxo obrigatorio, guardrails e uso da skill base `$playwright`.
  - Criado `references/proj-financa-v1.md` com rotas, matriz de CRUD, checkpoints de UX/contrato e observacoes de divergencia conhecidas.
  - Issue `DEV-150` criada e mantida em andamento no Linear para rastreio.
- **Check:** Estrutura do skill pronta para validacao automatica com `quick_validate.py`.
- **Act:** Proximo uso do skill deve gerar achados reproduziveis sobre UI/contrato sem precisar reconstruir matriz manualmente.

## 2026-03-13 — Skill local de design frontend (Claude Code `frontend-design`) (DEV-151)
- **Plan:** Criar skill local no repo inspirada no plugin `plugins/frontend-design` do Claude Code, para padronizar pedidos de UI com melhor qualidade de design.
- **Do:**
  - Referencia consumida via Context7 e leitura direta do GitHub (README + SKILL do plugin).
  - Criada skill local em `.codex/skills/design-frontend-claude-code/` com `SKILL.md`, `agents/openai.yaml` e `references/origem-frontend-design.md`.
  - Criado runbook local em `.codex/napkin.md` para registrar padrao de skills locais.
- **Check:** Validacao do skill executada com `quick_validate.py`.
- **Act:** Issue `DEV-151` atualizada no Linear com caminho dos artefatos e estado.

## 2026-03-14 — Filtro global de competencia mensal na sidebar (DEV-163, DEV-164)
- **Plan:** Corrigir inconsistência de contexto entre telas ao unificar competência mensal (YYYY-MM) em fonte única e expor seletor global na sidebar, sem impactar Panorama Anual.
- **Do:**
  - Docs: atualizado `docs/canonicos/UX_BLUEPRINT.md` para refletir seletor global de competência na sidebar e remoção de seletores locais do topo (Dashboard e Recorrências).
  - Linear: criado projeto "Filtro global de competência mensal" e issues `DEV-163` (bugfix) e `DEV-164` (feature).
  - Frontend:
    - Criado provider global `CompetenciaMensalProvider` com persistência em `localStorage`.
    - Criado componente de UI `SeletorCompetenciaMensal` na sidebar.
    - Migradas telas Dashboard, Lançamentos e Recorrências para consumir competência global.
- **Check:** `npm run build` executado com sucesso.
- **Act:** Registrar evidências e checklist manual em `docs/logs/TEST_LOG.md`.

## 2026-07-11 - DEV-262 - Acesso read-only para relatorios
- **Plan:** Definida abordagem com role PostgreSQL `report_readonly`, acesso por tunel/rede interna, sem segredo em git. Spec: `docs/superpowers/specs/2026-07-11-acesso-readonly-producao-design.md`. Plano: `docs/superpowers/plans/2026-07-11-acesso-readonly-producao.md`.
- **Do:** Criados artefatos `scripts/reporting/setup-report-readonly.sql`, `scripts/reporting/Test-ReportReadonly.ps1`, `scripts/reporting/sample-report-queries.sql` e `docs/USAGE_REPORTING.md`. Role criada no container PostgreSQL `q80kcs0gsck0co4sgc4sgcgk` sem abrir porta publica. Senha salva em variaveis de usuario Windows, fora do git.
- **Check:** Validacao read-only executada no PostgreSQL de producao: SELECT permitido; DDL/DML negados; database `financeiro_bl`; role `report_readonly`.
- **Act:** Manter acesso por SSH/container ou tunel/rede interna. `psql` local segue como melhoria de conveniencia; tentativa via `winget` foi interrompida porque o instalador ficou preso.

## 2026-12-12 - DEV-435 - Modelo multiusuario: workspaces, vinculos e workspace_id
- **Plan:** Fase 1 da v2.0.0. Dar dono aos dados financeiros com `workspaces` e `workspace_members`, `users.status`/`lastLoginAt`, migracao SQL versionada (nao `db:push`) que poe tudo no workspace "Familia". Nada executado em producao (execucao e da DEV-442, pelo Luan). DEV-436 (`refresh_tokens`) corre em paralelo e tambem mexe em `shared/schema.ts`.
- **Do:**
  - `migrations/0001_multiusuario_workspaces.sql` (transacao unica, idempotente) + `migrations/README.md` com a convencao `NNNN_descricao.sql`.
  - `scripts/db/contagem_linhas.sql` e `scripts/db/verificar_0001.sql` para o ensaio (DEV-439).
  - `shared/schema.ts`: tabelas `workspaces` e `workspace_members`; `workspaceId` NOT NULL + FK + indice em categories, payment_methods, recurrences, transactions, goals, reserves, investments; `users.status` e `users.lastLoginAt`.
  - Ponte temporaria em `server/storage.ts`: criacoes financeiras gravam no unico workspace existente e ignoram `workspaceId` vindo do corpo (create e update); usuario novo (convite ou `create-user`) vira membro desse workspace. Recusa com 500 se houver mais de um workspace. `server/seed.ts` cria o workspace "Familia"; backfill herda o workspace do lancamento.
  - Canonicos: `MODELO_DADOS.md` (arquivos e ordem da migracao), `RUNBOOK.md` (pasta de scripts), `USAGE.md` (banco local com dados).
- **Check:** tsc (client e server), `npm run build`, migracao do zero e sobre dados de teste, reexecucao, schema igual ao `drizzle-kit push`, smoke da API local. Detalhes em `docs/logs/TEST_LOG.md`.
- **Act / pendencias:**
  - DEV-437: escopo por workspace em todas as consultas e rotas; trocar a ponte pelo workspace do usuario autenticado; tirar `workspaceId` das respostas (API_CONTRACT diz que entidades financeiras nao expoem o campo; hoje ele aparece).
  - DEV-436/DEV-443: atualizar `lastLoginAt` no login e barrar usuario `blocked`.
  - DEV-443: grupos iniciais e `workspaceId`/`groupId` nos convites pendentes (script proprio).
  - DEV-439: ensaio sobre copia real do banco de producao.

## 2026-12-12 - DEV-437 - Escopo por workspace em todas as consultas e rotas
- **Plan:** Fase 1 da v2.0.0, maior risco da release. Resolver o workspace do usuario uma vez por requisicao e filtrar toda leitura, criacao, edicao e exclusao financeira por `workspace_id`; 404 para registro de outro workspace; decidir sobre RLS. Comportamento do casal inalterado. Em paralelo: DEV-436 (PR 10, `requireAuth` com Bearer, preenche `req.userId`) e DEV-438 (testes de isolamento).
- **Do:**
  - `server/workspace.ts` (novo): middleware `resolverWorkspace` (usa `req.userId` da DEV-436 quando existir, senao o cookie de sessao; usuario sem vinculo = 403), `workspaceDaRequisicao(req)` e `paraResposta` (tira `workspaceId` das respostas).
  - `server/storage.ts`: `workspaceId` como primeiro argumento de toda funcao financeira (CRUD, resumos mensal e anual, gasto por categoria, geracao de recorrencias, metas, reserva, investimentos e aportes); update e delete filtram por `id` + `workspace_id`; aportes conferem o pai; categoria, metodo e recorrencia de outro workspace em lancamento ou recorrencia = 400. A ponte `getWorkspacePadraoId` ficou so para `createUser` (convite com workspace de destino e da DEV-443).
  - `server/routes.ts`: `router.use(resolverWorkspace)` antes das rotas financeiras; toda chamada a storage leva o workspace; respostas financeiras sem `workspaceId`; GET/POST de aportes de meta ou investimento de outro workspace = 404.
  - Canonicos: `API_CONTRACT.md` (404 de aportes, 403 sem workspace), `MODELO_DADOS.md` (decisao sobre RLS), `RULES.md` (ponto unico de resolucao).
- **Check:** tsc (client e server), `npm run build`, smoke de isolamento com 3 usuarios em 2 workspaces sobre Postgres local descartavel (59 checagens). Detalhes em `docs/logs/TEST_LOG.md`.
- **Act / pendencias:**
  - RLS: decidido nao usar na v2.0.0 (motivo em `MODELO_DADOS.md`). Reavaliar se o banco ganhar acesso fora do backend.
  - DEV-438: transformar o smoke em testes automatizados (vitest + supertest) por rota.
  - DEV-443: permissoes por rota usam o mesmo ponto (`server/workspace.ts`) e o convite passa a definir o workspace (tirar a ponte de `createUser`).
  - `/api/admin/users` ainda lista usuarios de todos os workspaces: escopo de Acessos fica na DEV-443.

## 2026-12-13 - DEV-448 - Layout mobile do PWA no iPhone
- **Plan:** depois do deploy da v2.0.0, o app instalado no iPhone nao mostrava layout de celular. O video citado na issue nao estava anexado; diagnostico feito pelo codigo (viewport ok; diferenca de front v1 -> v2 pequena).
- **Do:**
  - `client/src/index.css`: campos com 16px abaixo de 768px (o iOS ampliava a pagina ao focar campo de 14px e o PWA ficava ampliado, com rolagem lateral); `text-size-adjust: 100%`.
  - `AnnualView.tsx`: lista em cartoes abaixo de 768px; tabela so a partir de `md`. Lancamentos e Recorrencias em cartoes ja vieram do PR #16.
  - `LayoutAplicativo.tsx` + `SeletorCompetenciaCompacto`: competencia na barra do topo do celular em Dashboard, Lancamentos e Recorrencias.
  - `Modal.tsx`: altura maxima dentro da area segura (antes `100vh - 2rem` passava do espaco com notch e barra inferior).
  - Canonico: `UX_BLUEPRINT.md`.
- **Check:** tsc, `npm run build`, `npm test` (87/87). Sem prints em 390px: sem navegador disponivel na nuvem.
- **Act / pendencias:** teste no iPhone (app instalado) pelo Luan. Recorrencias, Metas e Investimentos seguem com tabela que rola dentro do cartao.

## 2026-12-14 - DEV-449 - Visual no brand LifeStack (tirar a "cara de IA")
- **Plan:** pedido do Luan: o front-end estava com cara de template de IA (azul padrao shadcn, Inter, sombras em camadas, icone colorido em cada cartao, rotulos em caixa alta, frase generica no fim do Dashboard). Aplicar o brand board LifeStack v1.0 sem mudar telas, fluxos, contrato ou o layout mobile aprovado (DEV-448).
- **Do:**
  - `client/src/index.css` + `tailwind.config.ts`: tokens do brand (verde `#0E4D45` dominante, `#147066`, `#3DB8A6`, ambar `#D98E12` so acento, fundo `#FAF8F3`, texto `#17201D`); cartoes com borda e sem sombra; transicao so de cor; fontes Plus Jakarta Sans (titulos, `font-display`) e Public Sans (texto) via `@fontsource-variable`, no lugar da Inter.
  - Menu lateral em verde profundo; item ativo com regua luminosa; seletor de competencia adaptado ao fundo escuro.
  - `CartaoMetrica`: sem icone, marcador de cor + valor em Plus Jakarta Sans. Dashboard: subtitulo com o mes por extenso, dia do vencimento em destaque na lista, sem o card de "insight".
  - Rotulos e cabecalhos de tabela em caixa normal; paleta de categorias em harmonia com o brand (`lib/cores.ts`).
  - Logo, favicon, icones do PWA e `theme_color` no verde do brand (porta em ambar); cache do service worker v2 para trocar os icones.
  - Canonico: `UX_BLUEPRINT.md` (Layout 3.1).
- **Check:** tsc, `npm run build`, `npm test`. Prints antes/depois: ver PR.
- **Act / pendencias:** conferir no iPhone (PWA) e no desktop; icone na tela inicial so troca ao reinstalar o app. Merge e deploy com o Luan.

## 2026-12-14 - Plano da critica Impeccable (linguagem simples, estados e marca)
- **Plan:** critica do front-end (Impeccable) para pessoa leiga em financas. Parte do plano (tokens, fontes, sidebar verde, cartoes sem sombra, mes por extenso, lista mobile, logo e icones) ja estava no PR #20 (DEV-449); a critica foi feita sobre um checkout local desatualizado e os achados foram reavaliados contra o main (a6ca80a). Entram so os que seguiam validos. Sem migracao e sem mudanca de contrato da API. Sem issue no Linear: pedido direto do Luan.
- **Do:**
  - Marca: "Financa Familiar" → "Meu Controle" no header, `<title>`, manifest e login. Textos de e-mail em `server/email.ts` ficaram de fora (codigo do servidor).
  - Novos componentes: `Stacky`, `EstadoVazio`, `ErroCarregar`, `AvisoContext` (avisos). `Selo` com icone e sem ambar como texto. `Modal` com `fecharAoClicarFora`.
  - Visao do mes (Dashboard): "Falta pagar" em destaque, barras por categoria, botao Paguei, estados de carregando/erro/vazio.
  - Lancamentos em 5 colunas, status clicavel, confirmacao nomeando o item, erros visiveis. Modal de lancamento com Entrada/Saida no topo, "Como se repete?" explicado e erro por campo.
  - Recorrencias (entram/saem separados), Metas e Investimentos ("Guardar dinheiro", data local), Categorias (agrupadas por Entrada/Saida), Formas de pagamento (tipo define cartao), Panorama do ano (mes atual), login/convite/redefinicao, 404.
  - `api.ts`: erros em linguagem simples (sem "HTTP error"). `hojeISO` no lugar de `toISOString`.
  - Canonicos: `UX_BLUEPRINT.md` (Layout 3.2), `CONTEXT.md` (Stacky). Novos: `PRODUCT.md`, `DESIGN.md`.
- **Check:** tsc, `npm run build`. `npm test` 117/117 (Postgres descartavel local). Telas nao vistas rodando no navegador.
- **Act / pendencias:** conferir as telas no navegador e no celular (390px). Fora do escopo: "Desfazer" exclusao (precisa de rota nova), textos de `server/email.ts`, issue no Linear. Merge e deploy com o Luan.
