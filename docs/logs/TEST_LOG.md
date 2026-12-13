# Registro de Testes

## 2026-12-13 — DEV-447: seção Acessos e telas por permissão
- `npm test`: 116/116 no banco `financa_test` local e descartável. Novos em `tests/permissoes-ui.test.ts`: toda rota pede permissões do catálogo; Administrador abre todas as telas e Acessos; Membro e Leitor abrem as financeiras e não abrem Acessos; sem permissão nenhuma tela abre; Dashboard e Panorama dependem de `transactions.read`; Investimentos abre com reserva ou investimentos.
- `tsc --noEmit` (client e server) e `npm run build` OK.
- Não feito: conferência visual em navegador (390px, foco, leitor de tela). A máquina do agente não tem navegador instalado.

## 2026-12-13 — DEV-443: grupos de acesso, permissões por rota e migração 0004
- Ambiente: Postgres 16 local e descartável na máquina de nuvem do agente (porta 55440, bancos `financa_test` e `ensaio`). Nada executado contra produção; nenhum dado real usado.
- `npm test`: 110/110. Novos em `tests/grupos-de-acesso.test.ts`: AuthUser com `workspace` e `permissions` (web e por token); usuário sem grupo sem permissão; toda rota financeira tem permissão declarada (lê a pilha do router); Leitor lê tudo e recebe `403` em 16 gravações sem mudar o banco; resumos exigem `transactions.read`; mudança no grupo vale na requisição seguinte; catálogo, grupos iniciais e contagem de membros; criar, renomear, proteger e excluir grupos com trilha; grupo de outro workspace `404`; `groupIds` no PATCH (vazio ou de outro workspace `400`, não sair do Administrador, workspace não fica sem Administrador); só `isAdmin` muda `isAdmin` e convida para workspace novo; convite com grupo, sem grupo (Membro) e com grupo excluído (Membro); workspace novo com grupos iniciais, dono no Administrador e isolado.
- Migração: banco `ensaio` com o schema da v1 (`cd2f4d7`, `drizzle-kit push`), 2 usuários (um `isAdmin`) e `dados_sinteticos_v1.sql`. `ensaio_migracao.sh` com 0001 a 0004: `ENSAIO OK`, 0004 em 39 ms, reaplicação sem erro, contagens iguais nas 12 tabelas, `verificar_0001` e `verificar_0004` em zero (Administrador 15 permissões e 1 membro, Membro 14 e 1, Leitor 7 e 0); convite pendente recebeu workspace 1 e grupo Membro. `drizzle-kit push` com o schema da branch: "No changes detected". `0004_down` duas vezes e `0004` de novo: verificações em zero.
- App sobre o banco migrado (`tsx`, porta local): código em produção (`c1935b6`) faz login, lê categorias e resumo, admin vê `/admin/users` e o outro usuário recebe `403`, ou seja, a `0004` pode entrar antes do deploy. Código da branch: login traz `workspace` "Família" e as permissões (15 para o admin, 14 para o outro), mesmas respostas de acesso.
- `tsc` (client e server) e `npm run build` OK.

## 2026-12-13 — DEV-439: reensaio sobre o main `04fd975` e janela com todas as migrações pendentes
- Ambiente: o mesmo Postgres 16 local e descartável (porta 55432, bancos `ensaio_*`), na máquina de nuvem do agente. Nada executado contra produção; nenhum dado real usado. Branch da DEV-439 com o `main` `04fd975` (DEV-436, 437, 438, 441) mesclado; `npm ci` do `package-lock`.
- Cópia nova (`ensaio_main2`) restaurada do mesmo backup v1 de 12/12. `ensaio_migracao.sh` com `0001` e `0002` do `main` (idênticas às ensaiadas antes): `ENSAIO OK`, 99 ms e 20 ms, reaplicação sem erro, contagens iguais nas 12 tabelas, `verificar_0001.sql` em zero, owner = admin. `drizzle-kit push` com o schema do `main`: "No changes detected".
- App do `main` (dev, `tsx`) sobre a cópia migrada: impressão dos dois usuários idêntica à da v1 nas 32 leituras (`smoke_dados.mjs`); criar categoria gravou `workspace_id` = Família.
- Build de produção (`npm run build`, `NODE_ENV=production`) sobre a cópia migrada: com `ACCESS_TOKEN_SECRET` de 64 caracteres sobe, `GET /` 200, login por token devolve access e refresh, `/api/auth/me` e `/api/categories` 200 com Bearer, 1 linha em `refresh_tokens`. Com `ACCESS_TOKEN_SECRET=curto` não sobe ("deve ter pelo menos 32 caracteres"). Sem a variável, sobe derivando do `SESSION_SECRET`.
- `npm test` (banco `financa_test`): 61/65; as 4 falhas são os testes de bloqueio de usuário que dependem da `DEV-445`, como no `main`. `tsc --noEmit` e `npm run build` OK.
- Rollback B na cópia do `main`: `0002_down` e `0001_down` OK; sem colunas `workspace_id`, sem `workspaces` e `refresh_tokens`.
- `scripts/db/aplicar_migracoes.sh` (novo, usado na janela): `--listar` mostra a ordem sem aplicar; sem `CONFIRMO_BANCO` e com nome de banco errado para sem aplicar nada; aplicou `0001` e `0002` numa cópia v1 (contagens iguais, verificações em zero); segunda execução sem erro; com uma `0003` simulada na pasta aplicou só o que faltava; com uma `0004` simulada com erro parou nela, desfez a `0004` inteira e manteve as anteriores (código 1); a subpasta `rollback/` não é aplicada. Os comandos da janela (`docker cp` para `/tmp/v2`, contagem, aplicar, contagem) foram percorridos com a mesma estrutura de pastas numa cópia local. Não testado em imagem Alpine (busybox): o script só usa `sh`, `find`, `sort`, `date` e `psql`; o `--listar` no container de produção confirma antes de aplicar.

## 2026-12-12 — DEV-439: ensaio da migração v2.0.0, backup, restauração e rollback
- Ambiente: Postgres 16.15 local e descartável (porta 55432, bancos `ensaio_*`), na máquina de nuvem do agente. Nada executado contra produção; nenhum dado real usado.
- Banco de partida: schema da v1.x (`shared/schema.ts` do commit `051af2f`, antes do PR #11) via `drizzle-kit push`; dois usuários de teste criados com `server/scripts/create-user.ts` (um admin, um não); dados de `scripts/db/ensaio/dados_sinteticos_v1.sql`: 12 categorias, 6 métodos, 8 recorrências (ativa, pausada, cancelada, parcelada), 460 transações (154 ligadas a recorrência, 16 parceladas, 8 sem categoria, pagas e em aberto), 3 metas/54 aportes, 2 reservas/46 aportes (com resgate), 3 investimentos/72 aportes, 4 tokens. Guarda do script testada: segunda execução abortada.
- Scripts ensaiados: `0001_multiusuario_workspaces.sql` (main `1c7e20b`) e `0002_refresh_tokens.sql` da branch do PR #10 (`59a949d`, já com o main), aplicados com `scripts/db/ensaio/ensaio_migracao.sh` a partir da worktree do PR #10.
- Backup e restauração: `pg_dump -Fc` (39 KB, 13 `TABLE DATA`, SHA-256 conferido), `pg_restore --no-owner --no-privileges --exit-on-error` em banco novo: contagens das 12 tabelas, schema e sequences iguais ao original.
- Migração na cópia restaurada: `0001` em 62 ms, `0002` em 38 ms; reaplicação das duas sem erro (idempotentes); contagens antes = depois nas 12 tabelas; `verificar_0001.sql` com as 5 verificações em 0; 1 workspace "Família", 2 vínculos (admin = owner, outro = member), `refresh_tokens` vazia. `drizzle-kit push` com o schema do PR #10 e com o do main (só `0001`): "No changes detected".
- Aplicação sobre a cópia: app da v1 sobre o banco v1 e app do PR #10 sobre o banco migrado, mesmo roteiro de leitura com os dois usuários (`scripts/db/ensaio/smoke_dados.mjs`, 15 rotas: categorias, métodos, recorrências, metas, reserva e aportes, investimentos, resumo/categorias/transações de 11 e 12/2026, Panorama 2025 e 2026). Impressões idênticas (itens e hash, ignorando `workspaceId`). Na v2: criar categoria e transação gravou `workspace_id` = Família; login por token devolveu access + refresh e criou 1 linha em `refresh_tokens`.
- Compatibilidade código x banco: app do `main` sobre banco v1 dá 500 no login (`column "status" does not exist`); app da v1 sobre banco migrado lê, mas toda criação dá 500 (`workspace_id` NOT NULL). Conclusão: deploy da v2 só depois da migração, e rollback sempre de banco e código juntos.
- Cenário sem admin: com todos os usuários `is_admin = false`, a `0001` deu owner ao usuário mais antigo.
- Rollback A (restaurar backup): em banco novo e no mesmo banco (`DROP SCHEMA public CASCADE` + `pg_restore`): contagens iguais ao backup; schema igual ao v1 (única diferença: comentário do schema `public`, cosmético).
- Rollback B (`migrations/rollback/0002_*_down.sql` e `0001_*_down.sql`), sobre a cópia migrada com 1 categoria e 1 transação novas: rodado duas vezes sem erro; contagens mantidas (com os lançamentos novos); schema idêntico ao v1 e `drizzle-kit push` com o schema v1 "No changes detected"; app da v1 entra, lê e grava. Guardas: com 2 workspaces e com usuário bloqueado o script aborta sem alterar nada.
- Guardas do `ensaio_migracao.sh`: recusa sem `ENSAIO_COPIA_LOCAL=1`, com host remoto na URL, com `host=` na query e com `PGHOST` remoto; aceita socket local.
- Pendente (Luan, antes da DEV-442): repetir o ensaio com a cópia restaurada do backup real de produção (`docs/MIGRACAO_V2_PRODUCAO.md`, seção 1) e revisar o passo a passo da janela.

## 2026-12-13 — DEV-445: governança de acessos e bloqueio de usuário
- Ambiente: nuvem (agente), Node 22, `npm ci` do `package-lock`, Postgres 16 local e descartável (porta 5520, banco `financa_test`), `TEST_DATABASE_URL` apontando para ele. Nenhum banco de desenvolvimento ou produção usado; nenhum e-mail real (`server/email.ts` substituído por funções falsas no teste).
- Base: `main` em `04fd975` (DEV-435, 436, 437 e 438 já no `main`; `npm test` dava 61 de 65, com 4 falhas de bloqueio).
- `npm test`: 3 arquivos, **87 de 87 passam**.
  - `bloqueio-usuario.test.ts`: os 4 que falhavam (sessão aberta, gravação, `/auth/me` e login de bloqueado) agora passam.
  - `acessos-admin.test.ts` (novo, 22): sem `access.manage` → `403` em todas as rotas de Acessos; lista só o workspace do admin; outro workspace → `404` sem alterar nada; trilha de um workspace invisível para o admin de outro; bloquear derruba sessão web, recusa login web e por token, invalida access token ainda válido e revoga o refresh; desbloquear devolve o acesso; repetir não duplica a trilha; proteções (não se bloqueia, não se exclui, não tira o próprio admin, workspace não fica sem dono); sem cadastro aberto; editar com antes e depois na trilha; e-mail duplicado ou inválido → `400`; reset de senha envia e-mail, o link funciona e o token não aparece na trilha; falha de e-mail → `502` sem trilha; convite e convites pendentes; excluir derruba a sessão; paginação e limites da trilha; `lastLoginAt` no login web e por token; senha errada de bloqueado → `401`.
- Migração `0003_audit_log.sql`: banco com o schema do `main` via `drizzle-kit push`, um workspace e um usuário; `0003` aplicada duas vezes (segunda só com avisos "already exists"); `drizzle-kit push` com o schema da branch: "No changes detected"; contagem de `users` igual.
- Rollback `rollback/0003_audit_log_down.sql` (pedido pelo roteiro da DEV-439): `0003` aplicada duas vezes, uma linha gravada em `audit_log`, `0003_down` rodado duas vezes (tabela removida, `users` e `workspaces` intactos); em seguida `0002_down` e `0001_down` do PR #14 nessa ordem voltaram o banco à v1; reaplicar `0001`, `0002` e `0003` e `drizzle-kit push` com o schema da branch: "No changes detected".
- `npx tsc -p tsconfig.server.json --noEmit`, `npx tsc --noEmit` e `npm run build`: OK.

## 2026-12-12 — DEV-441: PWA no iPhone
- Ambiente: nuvem, Node 22, `npm ci` do `package-lock`. Sem navegador disponível (Chrome/Playwright ausentes), então sem Lighthouse nem screenshot.
- `npx tsc --noEmit -p tsconfig.json`: sem erros. `npm run build`: OK; `dist/public` contém `manifest.webmanifest`, `sw.js` e `icons/`.
- Build servido localmente (express.static + mesma CSP de `server/index.ts`): `manifest.webmanifest` → `application/manifest+json`; ícones 180/192/512 em `image/png` com dimensões iguais às do manifest; `sw.js` → `application/javascript`, sintaxe válida (`node --check`); `index.html` com manifest, `apple-touch-icon`, `viewport-fit=cover`, `apple-mobile-web-app-capable` e `theme-color`. Resultado: nenhuma falha nos critérios de instalabilidade.
- Pendente (Luan, iPhone real): instalar pelo Safari, abrir em tela cheia, conferir ícone, barra do topo abaixo do notch, fim das listas acima da barra inferior e o menu lateral.

## 2026-12-12 — DEV-436: login por token (access + refresh rotativo)
- Ambiente: Postgres 16 local e descartável (porta 5499, banco `dev436`), schema do `main` via `drizzle-kit push` + `migrations/0002_refresh_tokens.sql` aplicado duas vezes (idempotente). API com `npx tsx server/index.ts`, `NODE_ENV` de desenvolvimento. Nada contra produção.
- Schema: `drizzle-kit push` com o schema da branch sobre o banco migrado pelo SQL respondeu "No changes detected".
- `scripts/tests/auth-token-e2e.mjs`: 50/50 PASS (cookie web, TokenPair, Bearer, tokens adulterado/expirado/outro segredo, rotação, reuso, corrida, logout, expiração do refresh, reset de senha, exclusão, rate limit).
- Log do servidor sem tokens nem hashes.
- `npx tsc -p tsconfig.server.json --noEmit`, `npx tsc --noEmit` e `npm run build`: OK.
- Reteste depois do merge do `main` com a `DEV-435`: banco novo com o schema anterior à v2, dois usuários, `0001` e `0002` aplicados em ordem (`0002` duas vezes); `drizzle-kit push` "No changes detected"; e2e 50/50; `tsc` e build OK.

## 2026-12-12 — DEV-438: testes de isolamento entre workspaces (`npm test`)
- Ambiente: nuvem (agente), Postgres 16 local e descartável (`financa_test`, porta 5510), `TEST_DATABASE_URL` apontando para ele. Nenhum banco de desenvolvimento ou produção usado.
- Base: `main` em `1c7e20b` (PR #11, DEV-435, já com `workspace_id` no schema; sem o escopo por workspace da DEV-437).
- `npm test`: 2 arquivos, 65 testes. **13 passam, 52 falham** (esperado até a DEV-437):
  - Passam: casal (A2) enxerga os dados de A nos 7 recursos; A vê os próprios valores no resumo do mês; sem sessão, todas as leituras financeiras → 401; teste de cobertura (toda rota financeira de `routes.ts` tem caso); bloqueio: controle antes, A2 não afetado, desbloqueio volta a entrar.
  - Falham por vazamento: B lista categorias, métodos, lançamentos, recorrências, metas, investimentos e reserva de A; edita (200) e apaga (200, ou 409/500 por FK) registros de A; lê, cria e apaga aportes de metas, investimentos e reserva de A; resumos mensal/anual de B somam valores de A; `/recurrences/generate` de B gera lançamentos da recorrência de A; filtro `workspaceId` na query não é ignorado.
  - Falham pela ponte da DEV-435: criação via API (`POST`) responde 500 com mais de um workspace; referências cruzadas respondem 500 em vez de 400 (e PATCH de lançamento de B para categoria de A responde 200).
  - Falham por bloqueio não verificado: sessão aberta de usuário bloqueado segue com 200 e grava; `/auth/me` 200; login 200 em vez de 403.
- Compilação: `tsc` server e client sem erros; `npm run build` OK; `node dist/server.js` sobe com o `server/app.ts` novo (401 em `/api/categories` sem sessão, 200 em `/`).

## 2026-08-03 — Task 13: Docs + verificação e2e final de gestão de contas (convite, admin, recuperação de senha)
- Ambiente: local (build produção — `npm run build` + `node dist/server.js`, `http://localhost:3001`), `DATABASE_URL` apontando para container Docker `financa-dev-db` (porta 5433, banco `financeiro_bl`). SMTP real (Hostinger, `noreply@meucontrole.cloud`) e `APP_URL=http://localhost:3001` setados via variável de ambiente do processo. Conta admin: `admin-teste@example.com` / `senha-forte-789` (criada na Task 7).
- Contexto: nesta rodada, `client/src/pages/CreateAccount.tsx` já tinha o fix do commit `f52b072` ("navigate to dashboard after invite redemption") aplicado — uma rodada anterior desta mesma task havia sido reportada como BLOCKED por causa desse bug (conta era criada e logada, mas a tela ficava em branco em `/criar-conta` em vez de cair no dashboard). Esta rodada reexecuta o checklist completo do zero com o fix já aplicado.
- Verificações de compilação:
  - `npx tsc --noEmit -p tsconfig.server.json`: erro só em `server/seed.ts:34` (pré-existente, não relacionado, confirmado no brief — ignorado).
  - `npx tsc --noEmit -p tsconfig.json`: sem erros.
  - `npm run build`: client (vite) + server (esbuild) OK, sem erros.
- Checklist manual (navegador, via `mcp__Claude_Browser__*`; `computer`/`read_page`/screenshot tiveram o mesmo problema de compositing já registrado na Task 12 — "the Browser pane is not displayed" —, então a evidência foi coletada via `javascript_tool` (preenchimento de campo React-controlled com native setter + `dispatchEvent`, cliques reais via `.click()`) e `read_network_requests`/`get_page_text` como evidência bruta de cada requisição HTTP disparada pelo browser):
  1. Login como admin → sidebar lista `Usuários -> /admin/users`. Login como conta comum (`voce@example.com`) → sidebar sem o item `Usuários`. OK.
  2. `/admin/users` → tabela carrega as 5 contas existentes. OK.
  3. Convidar `antunesizabel14@gmail.com` (email real de teste) → `POST /api/admin/users/invite` → 200 OK, sem erro no log do servidor, token real gravado em `tokens` (tipo `invite`, `used_at` nulo). Confirmação de chegada na caixa real fica para o controlador/humano verificar.
  4. **Resgate do convite (`/criar-conta?token=...`), o item que estava quebrado**: token de teste mintado via `storage.createToken` (mesmo padrão da Task 7, plaintext conhecido pra não depender de ler o email real). Email pré-preenchido corretamente. Preencher nome+senha, submeter → `POST /api/auth/invites/:token/redeem` → 200 OK. **Evidência concreta pós-fix, sem nenhuma navegação manual**: imediatamente após o 200, `location.pathname` já é `/` (capturado via `javascript_tool`) e `get_page_text` mostra o dashboard real (`Dashboard`, `Visão geral das suas finanças`, `ENTRADAS`, `SAÍDAS`, `JÁ PAGO`, `FALTA PAGAR`, `Distribuição por Categoria`, `Próximos Vencimentos`), além da sidebar completa com o nome da pessoa recém-criada no rodapé. **Bug da rodada anterior confirmado corrigido.** Repetido 2x (email de teste descartável + conta temporária ligada ao email real de teste), mesmo resultado nas duas vezes.
  5. Deslogado, `/criar-conta` sem token → "Cadastro só por convite. Peça pro admin te convidar." OK.
  6. "Esqueceu a senha?" → pedir reset pro mesmo email real (via conta temporária criada pra esse endereço, sem consumir o convite real pendente) → `POST /api/auth/forgot-password` → 200 OK, sem erro no log do servidor, token real gravado em `tokens` (tipo `reset`). Confirmação de chegada na caixa real fica para o controlador verificar.
  7. Abrir link do reset (`/redefinir-senha?token=...`, token de teste mintado) → definir senha nova → `POST /api/auth/reset-password/:token` → 200, mensagem "Senha redefinida. Entre com a senha nova." exibida. Clique em "Ir para o login" → `navigate("/")` (padrão já existente em `ResetPassword.tsx`) → tela de Login. Login com a senha nova → `POST /api/auth/login` → 200, caiu direto no dashboard. OK.
  8. Admin edita nome de outra conta (`teste@example.com` → "Teste Editado R2") → `PATCH /api/admin/users/1` → 200, tabela atualizada na hora. OK.
  9. Admin tenta remover o próprio `isAdmin` / se autodeletar → bloqueado em duas camadas: UI (checkbox "É admin" e botão excluir da própria linha vêm `disabled=true`) e servidor (`PATCH /api/admin/users/10 {isAdmin:false}` → 400 "Voce nao pode remover seu proprio acesso de admin"; `DELETE /api/admin/users/10` → 400 "Voce nao pode deletar a propria conta"). OK.
  10. Admin deleta a conta criada por convite → `DELETE /api/admin/users/15` → 200, some da tabela na hora. Sessão dessa conta aberta em paralelo (via `curl` com cookie jar próprio, simulando "outra aba") confirmada viva antes (`GET /api/auth/me` → 200) e morta depois (`GET /api/auth/me` → 401 "Nao autenticado") do delete. OK.
- Nota operacional: rate limit de login (5 tentativas / 15 min, por IP, em memória) foi atingido no meio da bateria de testes (many logins consecutivos via browser + curl na mesma janela); contornado reiniciando o processo do servidor (limiter em memória zera; sessões continuam válidas porque ficam na tabela `session` do Postgres, não em memória).
- Resultado: todos os itens do checklist da Task 13 passaram, incluindo o item 4 que havia falhado na rodada anterior (BLOCKED) antes do fix `f52b072`. Nenhum bug novo encontrado.
- Limpeza pós-teste: contas de teste temporárias (`convite-e2e-task13-r2@example.com`, conta temporária ligada a `antunesizabel14@gmail.com`) deletadas via a própria UI admin ao final. Convites reais pendentes (tokens id=9 e id=16 na tabela `tokens`, não resgatados) deixados de propósito para o controlador clicar o link de verdade recebido por email e validar o envio ponta a ponta. Banco voltado a 5 contas (mesmas de sempre, com `Teste Editado R2` e `Teste Hang Editado` como artefato dos testes de edição, mesmo padrão de artefato das Tasks 7/12). Servidor e preview do browser finalizados ao término.

## 2026-08-02 — Task 12: Nome do usuário e logout na sidebar + verificação e2e da camada de autenticação
- Ambiente: local (build produção — `npm run build` + `npm start`, `http://localhost:3001`), `DATABASE_URL` apontando para container Docker `financa-dev-db` (porta 5433). Conta de teste: `voce@example.com` / `senha-forte-123` (criada na Task 5).
- Verificações de compilação:
  - `npx tsc --noEmit -p tsconfig.json`: sem erros.
  - `npm run build`: client (vite) + server (esbuild) OK, sem erros.
- Checklist manual (navegador, via `mcp__Claude_Browser__*`, com `read_page`/`get_page_text`/`read_network_requests` como evidência):
  - Acessar a raiz sem estar logado → apenas tela de login (`Email`, `Senha`, `Entrar`); nenhum item de sidebar ou dado financeiro presente na árvore de acessibilidade. OK.
  - Senha errada → mensagem "email ou senha invalidos" exibida, permanece na tela de login. OK.
  - Login com a conta da Task 5 → app completo carregado (Dashboard); sidebar com nome da pessoa ("Seu Nome") no rodapé, `title` com o e-mail (`voce@example.com`) como tooltip. OK.
  - Navegação entre páginas (`/transactions`, `/goals`) → conteúdo de cada página carregado corretamente, sidebar mantida. OK.
  - Reload (F5, navegação forçada) logado → `GET /api/auth/me` retornou `200 OK` após o reload, app continua logado sem pedir senha novamente. OK.
  - Clique em "Sair" → `POST /api/auth/logout` retornou `200 OK`, tela volta para login (somente `Email`/`Senha`/`Entrar`). OK.
  - Reload após logout → `GET /api/auth/me` retornou `401 Unauthorized`, permanece na tela de login (sessão realmente encerrada no servidor, não é só estado do React). OK.
- Resultado: todos os itens do checklist da Task 12 passaram. Nenhum bug encontrado.
- Observação de ferramenta (não é bug do app): o `computer` tool teve cliques sintéticos intermitentes sem efeito nesta sessão (screenshot também falhou com "the Browser pane is not displayed, so the page is not compositing frames") — confirmado como problema geral do ambiente e não do app (um clique de controle em "+ Novo Lançamento", não relacionado a auth, também não abriu o modal na mesma janela de falha). Cada passo abaixo foi reexecutado até produzir uma requisição de rede nova e correspondente (ver runbook "Fix — evidência bruta" abaixo).

### Fix — evidência bruta (rodada de reverificação pós-review, mesmo dia)
Reexecução dos passos dependentes de clique com output literal (não parafraseado) de `read_network_requests`/`get_page_text`/`javascript_tool`, no mesmo ambiente (`npm start`, `http://localhost:3001`, mesma conta `voce@example.com`/`senha-forte-123`, mesmo banco Docker `financa-dev-db`):

1. Raiz sem login — `read_page` (filter interactive):
   ```
   textbox [ref_1] type="email"
   textbox [ref_2] type="password"
   button "Entrar" [ref_3] type="submit"
   ```
2. Senha errada — `read_network_requests` (urlPattern=login):
   ```
   [29612.252] POST http://localhost:3001/api/auth/login → 401 Unauthorized
   ```
   `get_page_text`:
   ```
   Email
   Senha

   email ou senha invalidos

   Entrar
   ```
3. Login correto — `read_network_requests` (urlPattern=auth):
   ```
   [29612.253] POST http://localhost:3001/api/auth/login → 200 OK
   ```
   `javascript_tool` (leitura do span do rodapé da sidebar, apenas inspeção, sem alterar estado):
   ```
   {"text":"Seu Nome","title":"voce@example.com"}
   ```
4. Navegação `/transactions` — `get_page_text`:
   ```
   Lançamentos

   Gerencie suas receitas e despesas

   Novo Lançamento
   Todos
   Pagos
   Pendentes
   Atrasados
   ```
5. Reload logado (force navigate em `/transactions`) — `read_network_requests` (urlPattern=auth/me), última linha nova:
   ```
   [29612.342] GET http://localhost:3001/api/auth/me → 200 OK
   ```
6. Clique real em "Sair" (`computer left_click` por `ref`, 8ª tentativa nesta rodada até compositar) — `read_network_requests` (urlPattern=logout), última linha nova:
   ```
   [29612.397] POST http://localhost:3001/api/auth/logout → 200 OK
   ```
   `get_page_text` logo em seguida:
   ```
   Finança Familiar

   Entre com sua conta.

   Email
   Senha
   Entrar
   ```
7. Reload após logout (force navigate na raiz) — `read_network_requests` (urlPattern=auth/me), última linha nova:
   ```
   [29612.432] GET http://localhost:3001/api/auth/me → 401 Unauthorized
   ```
- Conclusão do fix: os 7 itens do checklist reproduzidos com IDs de requisição/timestamps novos e distintos a cada passo (nenhum reaproveitamento de request antiga). Nenhuma mudança de código — apenas evidência. Servidor (`npm start`, PID na porta 3001) finalizado com `taskkill` ao final; `curl` confirmou porta 3001 sem resposta (`000`) após o encerramento.

## 2026-04-16 — DEV-222/DEV-223: Dashboard (Já Pago/Falta Pagar) + barra de totais em Lançamentos
- Ambiente: local (build produção + Node em `http://127.0.0.1:3001`).
- Verificações:
  - `npm run build` OK.
  - Dashboard (`/`): cards com rótulos `Já Pago` e `Falta Pagar` visíveis.
  - Lançamentos (`/transactions`): barra resumo abaixo chips com `Total Geral` e `Total Pago`.
  - Lançamentos (`/transactions`): troca aba `Pagos` mantém barra e estado atualizado.
- Evidência Playwright:
  - `/`: `Já Pago`, `Falta Pagar`, subtítulos operacionais presentes.
  - `/transactions`: `Total Geral`, `Total Pago`, `Resumo da lista filtrada visível.` presentes.
- Limitação:
  - API local indisponível — banco não conectado (`ECONNREFUSED ::1:5433`), dados zerados.
  - Rodada valida layout, posicionamento, renderização. Recálculo com massa real pendente (DB ativo).

## 2026-03-14 — Migracao visual Layout 3.0 (DEV-162)
- Ambiente: local (Vite + Express).
- Verificacoes:
  - `npm run build` OK.
  - Rotas com novo layout: `/`, `/transactions`, `/recurrences`, `/categories`, `/payment-methods`, `/annual`, `/goals`, `/investments`.
  - Modais reestilizados: lancamento e confirmacao (exclusoes/geracao).
- Validacao visual:
  - Comparar manualmente com prints em `artifacts/playwright/layout-3.0-lovable/`.

## 2026-03-14 — DEV-162: Validacao CRUD visual + contrato (Playwright) — Layout 3.0
- Ambiente: local (`http://localhost:5000`).
- Sessao Playwright: `dev162`.
- Evidencias: `artifacts/playwright/dev-162-20260313-230715/.playwright-cli/`.
- Fluxos validados (matriz prioritaria):
  - Categorias (`/categories`): criar/editar/excluir + bloqueio `409` em uso.
  - Lancamentos (`/transactions`): criar/editar/excluir + toggle `Pago` só para `exit`.
  - Metodos Pagamento (`/payment-methods`): criar/editar/excluir (nao-cartao e cartao com fechamento/vencimento).
  - Recorrencias (`/recurrences`): criar/editar/pausar/deletar/reativar + `Gerar Mes` (`POST /api/recurrences/generate?month=YYYY-MM`).
- Fluxos validados (matriz secundaria):
  - Metas (`/goals`): criar/editar/excluir + criar/excluir aporte.
  - Reserva/Investimentos (`/investments`): criar/editar/excluir reserva + aporte; criar/editar/excluir investimento + aporte.
  - Smoke: Dashboard (`/`) e Panorama Anual (`/annual`) carregando e chamando endpoints canônicos.
- Bugs corrigidos:
  - `client/src/pages/Recurrences.tsx`: `ReferenceError: categoryId is not defined` corrigido, payload/validacoes ajustados.
  - `client/src/pages/PaymentMethods.tsx`: acoes cartao com `z-index` — evita clique bloqueado por elementos do card.
- Observacoes (nao-bloqueantes):
  - `GET /api/reserve` retorna `404` sem reserva (UI trata com botao "Criar", mas browser registra erro).
  - `GET /favicon.ico` retorna `404` no dev server.

## 2026-01-30 — Backend local (recorrencias)
- Ambiente: local com tunel SSH, `DATABASE_URL` apontando VM.
- Cenarios:
  - Financiamento: startDate 2026-01-18, dayOfMonth 18, installmentTotal 18, amountCents 53700.
  - Aluguel: startDate 2026-01-15, dayOfMonth 15, endDate 2029-12-31, amountCents 230000.
  - Compra Monitor: startDate 2026-01-18, dayOfMonth 18, installmentTotal 5, amountCents 10000.
- Resultados:
  - Criacao e listagem OK.
  - Geracao 2026-02: 3 transacoes (2 parceladas + 1 fixa).
  - Idempotencia OK: nova geracao mesmo mes sem duplicatas.
  - Pausa aluguel OK: geracao 2026-03 sem transacao de aluguel.

## 2026-01-31 — Backend no Replit (recorrencias)
- Ambiente: Replit + Postgres Neon.
- Recorrencias (ids 4, 5, 6):
  - Financiamento (id=4): parcelado, 18x R$537,00, dia 18, startDate 2026-01-18, endDate 2027-06-18.
  - Aluguel (id=5): fixo, R$2.300,00, dia 15, startDate 2026-01-15, endDate 2029-12-31.
  - Monitor (id=6): parcelado, 5x R$100,00, dia 18, startDate 2026-01-18, endDate 2026-05-18.
- Resultados:
  - Geracao 2026-02: 3 transacoes (Financiamento 2/18, Aluguel, Monitor 2/5).
  - Idempotencia OK: nova geracao retornou array vazio.
  - Pausa Aluguel (id=5): status `paused`.
  - Geracao 2026-03: 2 transacoes (Financiamento 3/18, Monitor 3/5). Aluguel pausado nao gerou.
- Validacoes:
  - `recurrenceId` presente em todas transacoes.
  - `installmentIndex` incrementando corretamente (2, 3, ...).
  - `installmentTotal` consistente (18 e 5).
- Conclusao: backend conforme `docs/canonicos/API_CONTRACT.md` e `docs/canonicos/MODELO_DADOS.md`.

## 2026-02-06 — Categorias (CRUD via Tela de Lancamentos)
- Ambiente: local (Vite + Express).
- Cenarios:
  - Criar categoria (nome + tipo + orcamento opcional).
  - Editar selecionada no filtro.
  - Excluir sem referencias (sucesso).
  - Excluir em uso (bloqueio `409` com mensagem).
- Verificacoes:
  - Lista recarrega apos salvar/excluir.
  - Categoria criada fica selecionada no filtro.
  - Erros API aparecem na tela.

## 2026-02-06 — UI (refino visual)
- Ambiente: local.
- Verificacoes:
  - `npm run build` OK.
  - Sem animacoes CSS (removido `transition` da barra progresso).

## 2026-02-06 — Performance (front)
- Ambiente: local.
- Verificacoes:
  - `npm run build` OK.
  - Chunks por pagina gerados (code-splitting por rota).

## 2026-02-13 — Controle de Pagamento (Lancamentos)
- Ambiente: local.
- Build: `npm run build` OK.
- Banco:
  - Local: `npm run db:push` falhou (`ECONNREFUSED 127.0.0.1:5433`).
  - VM Oracle: `npm run db:push` OK — colunas `is_paid` e `paid_at` em `transactions` aplicadas.
- API (VM Oracle):
  - PATCH exit marcar pago: `{ "isPaid": true, "paidAt": "YYYY-MM-DD" }` OK.
  - PATCH exit desmarcar: `{ "isPaid": false, "paidAt": null }` OK.
  - PATCH entry marcar pago: retorna `400` OK.
  - PATCH type exit pago -> entry: auto-limpa `isPaid=false`, `paidAt=null` OK.
  - GET `/api/months/2026-02/summary`: retorna `paidExitsCents` e `realBalanceCents` OK.
- UI:
  - Build contem textos esperados (Dashboard: "Valor Pago", "Saldo Real"; Lancamentos: coluna "Pago").

## 2026-02-14 — Deploy Coolify (Hostinger VPS)
- Ambiente: Coolify em `31.97.240.105`, app `proj-financa-v1`.
- Validacoes:
  - Deploy via MCP: `status=finished`.
  - `GET /` -> `200 OK` em `http://mwooggo4kcoow0wco4wsg80k.31.97.240.105.sslip.io/`.
  - `GET /api/` -> `404` imediato (sem timeout).
  - Banco PostgreSQL criado (`db-proj-financa-v1`), `DATABASE_URL` configurada.
- Pendencia:
  - `GET /api/categories` -> `500` `relation "categories" does not exist` (schema nao aplicado).

## 2026-03-13 — Navegacao (menu lateral)
- Ambiente: local.
- Verificacoes:
  - `npm run build` OK.
  - Menu lateral sticky (header + menu visiveis).
  - Padrao `.barra-topo` aplicado em Recorrencias e Investimentos.
  - A11y: skip link no header (teclado).
  - Grupo ativo destacado no menu.
  - Labels/titulos PT-BR com acentuação (menu + telas principais).
  - Labels formulários/tabelas PT-BR (ex: Descrição, Saída, Método, Mês).

## 2026-03-13 — DEV-154: Validacao CRUD visual + contrato (Playwright)
- Ambiente: local (Vite `http://localhost:5000` + Express `http://localhost:3001/api`).
- Banco: Postgres Docker em `localhost:5433` (`npm run db:push` aplicado).
- Motivacao: antes do fix, API retornava `500` genérico com DB indisponível. Após fix em `server/index.ts`, resposta inclui causa (ex: `ECONNREFUSED`).
- Fluxos validados (matriz prioritaria):
  - Categorias (criar `CODX Categoria 20260313`; criar `CODX Receita 20260313`).
  - Métodos Pagamento (criar `CODX PIX 20260313`).
  - Lançamentos (criar saída `CODX Lanche`; marcar pago; criar entrada `CODX Salário` — confirmar ausência checkbox).
  - Recorrências (criar `CODX Internet`; acionar `Gerar Mês`).
- Evidências Playwright:
  - `artifacts/playwright/dev-154-20260313/01-dashboard.png`
  - `artifacts/playwright/dev-154-20260313/02-transactions.png`
  - `artifacts/playwright/dev-154-20260313/07-metodo-criado.png`
  - `artifacts/playwright/dev-154-20260313/10-transacao-criada.png`
  - `artifacts/playwright/dev-154-20260313/11-transacao-paga.png`
  - `artifacts/playwright/dev-154-20260313/15-transacao-entry-criada.png`
  - `artifacts/playwright/dev-154-20260313/18-recurrence-criada-2.png`
  - `artifacts/playwright/dev-154-20260313/19-gerar-mes.png`
- Divergencias (follow-up, fora DEV-154):
  - Métodos Pagamento expõe `type` PT-BR (PIX/Dinheiro/...) enquanto `docs/canonicos/API_CONTRACT.md` define `cash|transfer|debit|credit_card|other`.
  - `playwright-cli network` registra verbos/URLs/status, sem payload completo (auditoria payload requer captura backend ou interceptação dedicada).

## 2026-02-18 — Recorrencias (endDate obrigatorio para parcelado)
- Ambiente: local.
- Verificacoes:
  - `npm run build` OK.
  - Backend exige `endDate` quando `group = installment` em `POST/PATCH /api/recurrences`.
  - Front exige `dataFim` em grupo parcelado; rótulo muda para "Data fim" (sem "(opcional)").
- Observacao:
  - Cenarios manuais CRUD/geracao nao executados; validacao funcional UI/API pendente.

## 2026-02-18 — Validacao de ambiente em producao (deploy)
- Ambiente: producao (Coolify + dominio oficial).
- Evidencias:
  - Commit publicado em `main`: `6d1cecd97564b7e4875537e6a58274002ef11011`.
  - `curl -4 -I https://meucontrole.cloud` -> `200 OK`.
  - `curl -4 -I https://meucontrole.cloud/api/recurrences` -> `200 OK`.
  - `curl -4 -I http://mwooggo4kcoow0wco4wsg80k.31.97.240.105.sslip.io` -> `404` (endpoint provisório fora dominio oficial).
- Resultado: ambiente oficial acessivel, API respondendo.

## 2026-02-19 — Validacao de regra operacional (nao alterar banco de producao)
- Ambiente: documentacao canonica.
- Verificacoes:
  - `docs/canonicos/RULES.md`: proibicao explicita de alteracao banco em producao.
  - `docs/canonicos/RUNBOOK.md`: checklist pre-deploy e comandos proibidos.
  - `docs/USAGE.md`: sem instrucao de escrita em banco producao; lista comandos proibidos.
- Resultado: regra operacional consolidada — previne sobrescrita dados em producao.

## 2026-02-19 — Bugfix DEV-94 (auto-geracao no update de recorrencias)
- Ambiente: local (`http://localhost:3001/api`).
- Build: `npm run build` OK.
- Cenario:
  - Criada recorrencia `installment`: `startDate=2026-03-10`, `endDate=2026-04-10`, `installmentTotal=2`.
  - Antes update: `2` transacoes geradas confirmadas.
  - Editada para `group=fixed`, `endDate=null`.
  - Apos update: `24` transacoes para mesmo `recurrenceId` (range 24 meses).
- Resultado: auto-geracao em `PATCH /api/recurrences/{id}` funciona conforme regra 2 anos para fixo sem data fim.

## 2026-03-13 — Validacao estrutural do skill de teste visual
- Ambiente: local, sem execucao contra app publicada.
- Artefatos preparados:
  - skill `playwright-crud-visual-contrato`
  - referencia `proj-financa-v1.md` com matrizes prioritaria e secundaria
- Verificacoes planejadas:
  - validacao automatica via `quick_validate.py`
  - uso futuro do skill contra URL alvo para gerar evidencias UI/rede
- Observacao: nenhuma rodada funcional no navegador; apenas preparacao e validacao estrutural do skill.

## 2026-03-14 — DEV-163/DEV-164: Filtro global de competencia mensal (sidebar)
- Ambiente: local.
- Verificacoes:
  - `npm run build` OK.
- Checklist manual (UI):
  - Alterar competência no seletor global sidebar (input mês + setas).
  - Dashboard recarrega cards/blocos conforme mês ativo.
  - Lançamentos respeita mesmo mês.
  - Recorrências: "Gerar Mês" usa competência ativa.
  - Panorama Anual: continua usando só seletor de ano.

## 2026-07-11 - DEV-262 - Validacao acesso read-only relatorios
- Ambiente: PostgreSQL producao `db-proj-financa-v1` no Coolify, container `q80kcs0gsck0co4sgc4sgcgk`, database `financeiro_bl`.
- Segredo: senha da role nao registrada em git; variaveis de usuario Windows atualizadas (`REPORT_DB_NAME`, `REPORT_DB_USER`, `REPORT_DB_PASSWORD`, `REPORT_DATABASE_URL`).
- Comando operacional: validacao executada via SSH e `docker exec` com `psql` do container PostgreSQL.
- Resultado:
  - `SELECT current_database(), current_user;` passou.
  - SELECTs em `transactions`, `categories`, `payment_methods` passaram.
  - `CREATE TABLE public.report_readonly_probe` falhou como esperado.
  - `INSERT`, `UPDATE`, `DELETE` em `categories` falharam como esperado.
  - Saida final: `All read-only validation probes passed.`
- Observacao: `psql` nao estava no PATH local. Tentativa de instalacao via `winget install PostgreSQL.PostgreSQL.16` foi interrompida apos o instalador ficar preso; uso imediato documentado via SSH/container.

## 2026-12-12 - DEV-435 - Migracao 0001 multiusuario (ensaio local)
- Ambiente: PostgreSQL 16 local e descartavel na maquina da nuvem. Nenhum banco de producao acessado.
- Bancos de teste (schema v1 criado por `drizzle-kit push` com o `shared/schema.ts` do main antes da mudanca):
  - vazio (sem linhas);
  - com dados: dados de `replit.sql` (15 categorias) + dados sinteticos (2 usuarios, 1 admin; 2 metodos; 1 recorrencia; 240 lancamentos, parte paga e parte ligada a recorrencia; 2 metas com 12 aportes; 1 reserva com 8 aportes; 2 investimentos com 10 aportes; 1 convite pendente);
  - sem admin (2 usuarios sem `is_admin`).
- Resultados:
  - Migracao rodou do zero e sobre dados; reexecucao sem erro e sem mudanca (idempotente).
  - Contagens das 12 tabelas iguais antes e depois (`scripts/db/contagem_linhas.sql`).
  - Conteudo das colunas v1 identico antes e depois (md5 por tabela).
  - `scripts/db/verificar_0001.sql`: 0 linhas sem workspace, 0 fora do "Familia", 0 usuarios sem vinculo, 0 workspace sem owner. Admin vira `owner`, demais `member`; sem admin, o usuario mais antigo vira `owner`.
  - Schema migrado igual ao de `drizzle-kit push` com o `shared/schema.ts` novo (pg_dump --schema-only, ignorando ordem de colunas); `drizzle-kit push` sobre o banco migrado: "No changes detected".
  - Banco novo: `db:push` + `db:seed` cria o workspace "Familia" e os dados ja com `workspace_id`; a 0001 depois disso nao altera nada.
  - `tsc --noEmit` (client e server) OK; `npm run build` OK.
  - Smoke da API local sobre o banco migrado: `create-user` cria usuario e vinculo `member`; login; POST de categoria, metodo, lancamento, recorrencia (gerou 3 lancamentos), meta, investimento e aporte de reserva gravam no workspace 1; PATCH com `workspaceId: 999` no corpo nao muda o workspace.
- Fora deste ensaio: copia real do banco de producao (DEV-439).

## 2026-12-12 - DEV-437 - Escopo por workspace (smoke local)
- Ambiente: PostgreSQL 16 local e descartavel na maquina da nuvem (`drizzle-kit push` + `db:seed` no banco local). Nenhum banco de producao acessado.
- Dados: workspace 1 "Familia" (seed) com A1 (owner, admin) e A2 (member), workspace 2 com B1, e um usuario sem vinculo.
- Resultado: 59 checagens, 0 falhas, pela API (cookie de sessao):
  - Usuario sem workspace recebe 403.
  - Casal: A1 e A2 veem as mesmas categorias e lancamentos; A2 edita lancamento criado por A1 e A1 ve a edicao.
  - B1 nao ve categorias, metodos, lancamentos, recorrencias, metas, investimentos, reserva nem aportes de A; resumo do mes, panorama anual e gasto por categoria de B1 ficam zerados.
  - PATCH e DELETE de B1 em categoria, metodo, lancamento, recorrencia, meta, investimento e reserva de A = 404; DELETE de aportes de A = 404; GET/POST de aportes em meta e investimento de A = 404. Dados de A intactos depois.
  - Lancamento e recorrencia de B1 com categoria, metodo ou recorrencia de A = 400; A1 usando categoria de B1 = 400.
  - `POST /recurrences/generate` de B1 gera so a recorrencia de B1.
  - `workspaceId: 2` no corpo de A1 e ignorado (registro gravado no workspace 1); respostas nao trazem `workspaceId`.
- `tsc --noEmit` (client e server) OK; `npm run build` OK.
