# API Contract

## Convencoes
- Base path: `/api`.
- JSON em todas respostas e requisicoes.
- Datas em ISO 8601 (`YYYY-MM-DD`).
- Mes em formato `YYYY-MM`.
- Valores monetarios em centavos (inteiro), sufixo `Cents`.
- Todas as rotas exceto `/api/auth/*` publicas exigem autenticacao (cookie de sessao ou token Bearer) e sao escopadas ao workspace do usuario. Ver "Autenticacao, escopo e permissoes".

## Entidades

### Category
- id
- name
- kind: `income` | `expense`
- monthlyBudgetCents (opcional)

### PaymentMethod
- id
- name
- type: `cash` | `transfer` | `debit` | `credit_card` | `other`
- isCard (bool)
- paidInMonth (bool)
- closingDay (1-31, somente cartao)
- dueDay (1-31, somente cartao)

### Transaction
- id
- date
- description
- type: `entry` | `exit`
- amountCents
- categoryId
- paymentMethodId
- group: `fixed` | `variable` | `installment` | `entry`
- installmentGroupId (opcional)
- installmentIndex (opcional)
- installmentTotal (opcional)
- recurrenceId (opcional)
- isPaid (bool, default `false`, somente `exit`)
- paidAt (date ISO `YYYY-MM-DD`, nullable)

### Recurrence
- id
- description
- type: `entry` | `exit`
- group: `fixed` | `installment` | `entry`
- amountCents
- categoryId
- paymentMethodId
- startDate
- endDate (opcional; obrigatorio quando `group = installment`)
- dayOfMonth
- installmentTotal (opcional; obrigatorio quando `group = installment`)
- status: `active` | `paused`

### MonthSummary
- month
- entriesCents
- exitsCents
- paidExitsCents
- balanceCents
- realBalanceCents

Notas:
- `balanceCents` = Entradas - Saidas (**Saldo Projetado**).
- `realBalanceCents` = Entradas - Valor Pago (**Saldo Real**).

### CategorySpend
- categoryId
- categoryName
- budgetCents
- spentCents
- diffCents

### AnnualSummaryRow
- month
- entriesCents
- exitsCents
- balanceCents

### Goal
- id
- name
- targetCents
- currentCents
- progressPercent

### GoalContribution
- id
- goalId
- date
- amountCents

### Reserve
- id
- name
- currentCents

### ReserveContribution
- id
- date
- amountCents

### InvestmentAccount
- id
- name
- currentCents

### InvestmentContribution
- id
- investmentId
- date
- amountCents

## Endpoints

### Resumo mensal
- GET `/api/months/{month}/summary` -> MonthSummary
- GET `/api/months/{month}/categories` -> CategorySpend[]
- GET `/api/months/{month}/transactions?group={group}` -> Transaction[]

### Lancamentos
- GET `/api/transactions?month={YYYY-MM}&categoryId=&methodId=&type=` -> Transaction[]
- POST `/api/transactions` -> Transaction
- PATCH `/api/transactions/{id}` -> Transaction

Campos editaveis no PATCH: date, description, amountCents, categoryId,
paymentMethodId, type, group, installmentIndex, installmentTotal, isPaid, paidAt.

Regras:
- Somente `type = exit` aceita `isPaid = true`.
- Se `type = entry`, backend mantem `isPaid = false` e `paidAt = null`.

Erros:
- `400` ao marcar `isPaid = true` em lancamento `type = entry`.

### Recorrencias
- GET `/api/recurrences` -> Recurrence[]
- POST `/api/recurrences` -> Recurrence
- PATCH `/api/recurrences/{id}` -> Recurrence
- DELETE `/api/recurrences/{id}` -> `{ success: true, deletedUnpaidTransactions: number, detachedPaidTransactions: number }`
- POST `/api/recurrences/generate?month={YYYY-MM}` -> Transaction[]

Regras:
- `group = installment` exige `endDate` e `installmentTotal`.
- `POST /api/recurrences` e `PATCH /api/recurrences/{id}` disparam geracao automatica de transacoes.
- `group = fixed` com `endDate = null`: geracao cobre 24 meses a partir de `startDate`.
- Ao deletar recorrencia:
  - recorrencia removida;
  - transacoes vinculadas com `isPaid = false` excluidas;
  - transacoes vinculadas com `isPaid = true` **nao** excluidas, **desvinculadas** (`recurrenceId = null`) para preservar historico.
  - `404` quando `id` nao existir.

## Relatorios e recorrencias
- Relatorios mensais/anuais usam somente `transactions` como fonte de verdade.
- Recorrencias nao geradas nao impactam totais nem categorias.
- Geracao ocorre automaticamente no CRUD de recorrencias; tambem acionavel via endpoint mensal.
- Meses futuros gerados refletem nos totais do panorama anual.

## Padrao recomendado para recorrencias fixas
- Despesas fixas longas (aluguel, internet): `group = fixed`, `endDate = null`, `dayOfMonth` no vencimento.
- Reajuste de valor: criar nova recorrencia com novo `amountCents` e `startDate`; pausar recorrencia anterior.

### Metodos de pagamento
- GET `/api/payment-methods` -> PaymentMethod[]
- POST `/api/payment-methods` -> PaymentMethod
- PATCH `/api/payment-methods/{id}` -> PaymentMethod

### Categorias
- GET `/api/categories` -> Category[]
- POST `/api/categories` -> Category
- PATCH `/api/categories/{id}` -> Category
- DELETE `/api/categories/{id}` -> `{ success: true }`

Payloads:
- POST `/api/categories`
  - body: `{ name, kind, monthlyBudgetCents? }`
- PATCH `/api/categories/{id}`
  - Campos editaveis: `name`, `kind`, `monthlyBudgetCents`

Erros:
- `400` payload invalido (ex: `name` vazio, `kind` fora de `income|expense`, `monthlyBudgetCents` negativo).
- `404` quando `id` nao existir.
- `409` ao excluir categoria em uso por `transactions` ou `recurrences`.

### Panorama anual
- GET `/api/years/{year}/summary` -> AnnualSummaryRow[]

### Metas financeiras
- GET `/api/goals` -> Goal[]
- GET `/api/goals/{id}/contributions` -> GoalContribution[]
- POST `/api/goals/{id}/contributions` -> GoalContribution

### Reserva de emergencia
- GET `/api/reserve` -> Reserve
- GET `/api/reserve/contributions` -> ReserveContribution[]
- POST `/api/reserve/contributions` -> ReserveContribution

### Investimentos
- GET `/api/investments` -> InvestmentAccount[]
- GET `/api/investments/{id}/contributions` -> InvestmentContribution[]
- POST `/api/investments/{id}/contributions` -> InvestmentContribution
## Autenticacao, escopo e permissoes (v2.0.0)

### Regras gerais
- Duas formas de autenticar, aceitas em todas as rotas protegidas:
  - Cookie de sessao (web), como hoje.
  - `Authorization: Bearer <accessToken>` (PWA e futuro app).
  - Se a requisicao traz `Authorization`, so o Bearer vale: token ausente, invalido ou expirado responde `401` mesmo com cookie valido (sem reserva pelo cookie).
- Backend resolve, uma vez por requisicao: `userId`, `workspaceId` (pelo vinculo) e permissoes (pelos grupos). Rotas nao leem `req.session.userId` direto.
- Usuario com `status = blocked` recebe `403` em qualquer rota protegida e no login.
- Escopo por workspace:
  - Toda rota financeira (categorias, metodos, lancamentos, recorrencias, resumos mensal e anual, metas, reserva, investimentos) le e grava so no workspace do usuario.
  - `workspaceId` nunca e aceito no corpo nem na query; se vier, e ignorado.
  - Registro de outro workspace responde `404` (nao revela existencia).
  - Referencia a categoria/metodo/recorrencia de outro workspace responde `400`.
  - Aportes: `GET`/`POST` em `/goals/{id}/contributions` e `/investments/{id}/contributions` com meta ou investimento inexistente ou de outro workspace respondem `404`; excluir aporte de outro workspace responde `404`.
  - Usuario autenticado sem vinculo a workspace recebe `403` com `{ error: "Usuário sem workspace." }` nas rotas financeiras.
- Permissoes:
  - Leitura (`GET`) exige `<recurso>.read`; criacao, edicao e exclusao exigem `<recurso>.write`.
  - Resumos (`/months/*`, `/years/*`) exigem `transactions.read`; `POST /recurrences/generate` exige `recurrences.write`.
  - Sem a permissao: `403` com `{ error: "Você não tem permissão para esta ação." }`.
  - Catalogo e grupos iniciais em `MODELO_DADOS.md`.
- Entidades financeiras nao expoem `workspaceId` nas respostas (contrato das entidades acima inalterado).

### Entidades de acesso

#### AuthUser (resposta de login e `/auth/me`)
- id
- email
- name
- isAdmin (admin da plataforma)
- status: `active` | `blocked`
- workspace: `{ id, name }`
- permissions: string[] (permissoes efetivas no workspace)

#### TokenPair
- accessToken (curto, ~15 min, assinado pelo servidor, nao guardado no banco)
- accessTokenExpiresAt (ISO 8601 com hora)
- refreshToken (longo, 30 dias, rotativo; o cliente guarda e nunca exibe)
- refreshTokenExpiresAt
- user: AuthUser

#### AdminUser
- id
- email
- name
- isAdmin
- status: `active` | `blocked`
- lastLoginAt (nullable)
- role: `owner` | `member`
- groupIds: number[]
- createdAt

#### PendingInvite
- email
- groupId
- expiresAt
- createdAt

#### AccessGroup
- id
- name
- isSystem (grupos iniciais: Administrador, Membro, Leitor; nao podem ser excluidos)
- permissions: string[]
- memberCount

#### AuditEntry
- id
- createdAt
- actor: `{ id, name }` (nullable se o ator foi excluido)
- action
- targetType: `user` | `group` | `invite` | `workspace`
- targetId (nullable)
- metadata (objeto, sem senhas nem tokens)

### Sessao web (existente, documentado)
- POST `/api/auth/login` body `{ email, senha }` -> AuthUser (cria sessao)
- POST `/api/auth/logout` -> `{ success: true }`
- GET `/api/auth/me` -> AuthUser
- GET `/api/auth/invites/{token}` -> `{ email, workspaceName }`
- POST `/api/auth/invites/{token}/redeem` body `{ name, senha }` -> AuthUser (cria conta, vinculo ao workspace do convite e grupo do convite; cria sessao)
- POST `/api/auth/forgot-password` body `{ email }` -> `{ message }` (sempre a mesma resposta)
- GET `/api/auth/reset-password/{token}` -> `{ valid: true }`
- POST `/api/auth/reset-password/{token}` body `{ senha }` -> `{ success: true }` (revoga sessoes e refresh tokens do usuario)

Regras:
- Rate limit de login: 5 falhas por 15 min por IP (sucessos nao contam). Vale tambem para o login por token.
- Login (web e por token) e redeem atualizam `lastLoginAt`.
- Bloqueio so e revelado depois da senha certa: senha errada de usuario bloqueado responde `401`, como qualquer senha errada.
- Sessao ou access token de usuario bloqueado ou excluido deixa de valer na requisicao seguinte (`403` bloqueado, `401` excluido), inclusive em `/auth/me`.
- Nao existe rota de cadastro aberto: conta so nasce por convite (`redeem`).

Erros:
- `400` payload invalido ou convite/link invalido ou expirado.
- `401` email ou senha invalidos; nao autenticado.
- `403` usuario bloqueado: `{ error: "Acesso bloqueado. Fale com o administrador." }`.
- `429` rate limit.

### Auth por token (PWA e app)
- POST `/api/auth/mobile/login` body `{ email, senha, deviceName? }` -> TokenPair
- POST `/api/auth/mobile/refresh` body `{ refreshToken }` -> TokenPair
- POST `/api/auth/mobile/logout` body `{ refreshToken }` -> `{ success: true }`

Regras:
- Refresh e rotativo: cada chamada devolve par novo e revoga o refresh usado.
- Reuso de refresh ja revogado revoga toda a familia daquele dispositivo e responde `401`. Duas chamadas simultaneas com o mesmo refresh contam como reuso: o cliente deve serializar a renovacao (uma por vez).
- Logout revoga so o refresh daquele dispositivo. E idempotente: refresh desconhecido ou ja revogado tambem responde `{ success: true }`.
- Login e refresh respondem com `Cache-Control: no-store` e nao criam cookie de sessao.
- `deviceName` e opcional (texto livre, ate 100 caracteres) e serve so para identificar o dispositivo.
- Access token: JWT HS256 com `sub` = id do usuario, `typ = access`, validade de 15 min.
- `401` de refresh responde `{ error: "Sessão expirada. Entre novamente." }` (sem dizer se o token era invalido, expirado ou reutilizado).
- `user` traz `id`, `email`, `name`, `isAdmin` e `status` (desde a `DEV-445`); `workspace` e `permissions` chegam com a `DEV-443`, nas duas formas de login.
- Cookie de sessao do web continua funcionando sem mudanca.
- Onde o PWA guarda os tokens e decidido na `DEV-444` (nunca em log, URL ou mensagem de erro).

Erros:
- `400` payload invalido.
- `401` credenciais invalidas, refresh invalido, expirado ou reutilizado; access token expirado (cliente chama `/refresh`). Bloquear revoga os refresh tokens, entao o refresh de quem foi bloqueado normalmente responde `401`.
- `403` usuario bloqueado (login; refresh emitido antes do bloqueio e ainda nao revogado).
- `429` rate limit (login).

### Conta (usuario autenticado)
- DELETE `/api/auth/me` body `{ senha }` -> `{ success: true }`

Regras:
- Confirma com a senha atual.
- Exclui o usuario, revoga sessoes e refresh tokens e registra `account.deleted` no `audit_log`.
- Dados financeiros ficam no workspace.

Erros:
- `400` senha ausente.
- `401` senha incorreta.
- `409` quando ha outros membros no workspace e o usuario e o ultimo `owner` ou o ultimo membro do grupo Administrador (transferir antes).

### Acessos (somente `access.manage`)
Todas as rotas abaixo exigem `access.manage` e atuam so no workspace de quem chama.

> Estado em 2026-12-13 (`DEV-443`): `access.manage` e as permissoes financeiras vem dos grupos do usuario no workspace (`requirePermission` em `server/auth.ts`, conferido em toda rota). `isAdmin` (admin da plataforma) nao da permissao sozinho: e o unico que pode convidar para um workspace novo e mudar `isAdmin`; gerir outro workspace fica fora da v2.0.0. `DELETE /api/auth/me` (conta) ainda nao implementado.
Caminhos `/api/admin/users` existentes sao mantidos e estendidos.

Usuarios:
- GET `/api/admin/users` -> AdminUser[]
- GET `/api/admin/invites` -> PendingInvite[]
- POST `/api/admin/users/invite` body `{ email, groupId?, newWorkspaceName? }` -> `{ success: true }`
  - Sem `newWorkspaceName`: convida para o workspace do admin, no grupo `groupId` (grupo do workspace; sem `groupId`, grupo Membro). Se o grupo for excluido antes do resgate, a conta entra no Membro.
  - Com `newWorkspaceName` (so `isAdmin`): o convidado vira `owner` de um workspace novo, no grupo Administrador; `groupId` e ignorado.
- PATCH `/api/admin/users/{id}` body `{ name?, email?, groupIds?, role?, isAdmin? }` -> AdminUser
  - `groupIds`: lista com ao menos um grupo, todos do workspace; substitui os grupos do usuario.
  - `role`: `owner` | `member` (posse do workspace; permite transferir a posse).
  - `isAdmin` so pode ser alterado por `isAdmin`.
- POST `/api/admin/users/{id}/block` -> AdminUser (status `blocked`, revoga sessoes e refresh tokens; repetir nao gera nova linha na trilha)
- POST `/api/admin/users/{id}/unblock` -> AdminUser (repetir nao gera nova linha na trilha)
- POST `/api/admin/users/{id}/reset-password` -> `{ success: true }` (envia e-mail de redefinicao, o mesmo link de 1 hora do "Esqueci a senha"; admin nunca define nem ve senha; `502` se o e-mail falhar, sem linha na trilha)
- DELETE `/api/admin/users/{id}` -> `{ success: true }` (revoga sessoes e refresh tokens; dados financeiros ficam)

Grupos e permissoes:
- GET `/api/admin/permissions` -> string[] (catalogo)
- GET `/api/admin/groups` -> AccessGroup[]
- POST `/api/admin/groups` body `{ name, permissions }` -> AccessGroup
- PATCH `/api/admin/groups/{id}` body `{ name?, permissions? }` -> AccessGroup
- DELETE `/api/admin/groups/{id}` -> `{ success: true }`

Auditoria:
- GET `/api/admin/audit?limit=&before=` -> AuditEntry[] (mais recentes primeiro; `before` = id para paginar; `limit` padrao 50, maximo 200)

Regras:
- Toda acao de Acessos e de conta gera linha no `audit_log`. Acoes: `user.invited`, `user.updated`, `user.blocked`, `user.unblocked`, `user.password_reset_sent`, `user.deleted`, `group.created`, `group.updated`, `group.deleted`, `account.deleted`, `workspace.created`.
- Admin nao bloqueia, nao exclui e nao tira de si mesmo o grupo Administrador.
- A conta de um admin da plataforma (`isAdmin`) so tem o email trocado, e so e bloqueada ou excluida, por outro admin da plataforma. Quem so tem `access.manage` recebe `403` (a troca de email abriria o reset de senha para outro endereco e daria acesso a conta de admin).
- Enquanto tiver membros, workspace nao fica sem `owner` nem sem membro no grupo Administrador.
- Grupo `isSystem` nao pode ser excluido nem renomeado; permissoes do Administrador nao podem ser reduzidas.
- Grupo com membros nao pode ser excluido.
- Permissao fora do catalogo responde `400`. Nome de grupo e unico no workspace (`400` se repetido).
- `permissions` enviada e normalizada: sem repeticao, na ordem do catalogo, e `<recurso>.write` traz junto `<recurso>.read`.

Erros:
- `400` payload invalido; e-mail ja cadastrado; permissao fora do catalogo; protecoes acima.
- `403` sem `access.manage`; `newWorkspaceName` ou `isAdmin` sem ser admin da plataforma; email, bloqueio ou exclusao da conta de um admin da plataforma por quem nao e admin da plataforma.
- `404` usuario ou grupo inexistente, de outro workspace ou id invalido.
- `409` grupo com membros ou grupo `isSystem` na exclusao.
- `502` convite criado mas e-mail falhou (como hoje).
