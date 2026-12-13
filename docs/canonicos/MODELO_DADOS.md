# Modelo de Dados

## Diagrama ER
```mermaid
erDiagram
  categories o|--o{ transactions : category
  payment_methods o|--o{ transactions : payment_method
  recurrences o|--o{ transactions : recurrence
  goals ||--o{ goal_contributions : goal
  reserves ||--o{ reserve_contributions : reserve
  investments ||--o{ investment_contributions : investment
  workspaces ||--o{ categories : workspace
  workspaces ||--o{ payment_methods : workspace
  workspaces ||--o{ transactions : workspace
  workspaces ||--o{ recurrences : workspace
  workspaces ||--o{ goals : workspace
  workspaces ||--o{ reserves : workspace
  workspaces ||--o{ investments : workspace

  categories {
    int id PK
    int workspaceId FK
    varchar name
    varchar kind
    int monthlyBudgetCents "nullable"
  }

  payment_methods {
    int id PK
    int workspaceId FK
    varchar name
    varchar type
    boolean isCard
    boolean paidInMonth
    int closingDay "nullable"
    int dueDay "nullable"
  }

  transactions {
    int id PK
    int workspaceId FK
    date date
    text description
    varchar type
    int amountCents
    int categoryId "nullable"
    int paymentMethodId "nullable"
    varchar group
    varchar installmentGroupId "nullable"
    int installmentIndex "nullable"
    int installmentTotal "nullable"
    int recurrenceId "nullable"
    boolean isPaid
    date paidAt "nullable"
  }

  recurrences {
    int id PK
    int workspaceId FK
    text description
    varchar type
    varchar group
    int amountCents
    int categoryId "nullable"
    int paymentMethodId "nullable"
    date startDate
    date endDate "nullable"
    int dayOfMonth
    int installmentTotal "nullable"
    varchar status
  }

  goals {
    int id PK
    int workspaceId FK
    varchar name
    int targetCents
  }

  goal_contributions {
    int id PK
    int goalId FK
    date date
    int amountCents
  }

  reserves {
    int id PK
    int workspaceId FK
    varchar name
  }

  reserve_contributions {
    int id PK
    int reserveId FK
    date date
    int amountCents
  }

  investments {
    int id PK
    int workspaceId FK
    varchar name
  }

  investment_contributions {
    int id PK
    int investmentId FK
    date date
    int amountCents
  }
```

## Diagrama ER (acesso e multiusuario, v2.0.0)
```mermaid
erDiagram
  workspaces ||--o{ workspace_members : workspace
  users ||--o{ workspace_members : user
  workspaces ||--o{ access_groups : workspace
  access_groups ||--o{ access_group_permissions : group
  access_groups ||--o{ user_access_groups : group
  users ||--o{ user_access_groups : user
  users ||--o{ refresh_tokens : user
  users ||--o{ tokens : user
  workspaces o|--o{ audit_log : workspace
  users o|--o{ audit_log : actor

  workspaces {
    int id PK
    varchar name
    timestamp createdAt
  }

  workspace_members {
    int id PK
    int workspaceId FK
    int userId FK "unique"
    varchar role
    timestamp createdAt
  }

  users {
    int id PK
    varchar email "unique"
    varchar passwordHash
    varchar name
    boolean isAdmin
    varchar status
    timestamp lastLoginAt "nullable"
    timestamp createdAt
  }

  access_groups {
    int id PK
    int workspaceId FK
    varchar name
    boolean isSystem
    timestamp createdAt
  }

  access_group_permissions {
    int id PK
    int groupId FK
    varchar permission
  }

  user_access_groups {
    int id PK
    int userId FK
    int groupId FK
  }

  refresh_tokens {
    int id PK
    int userId FK
    varchar tokenHash "unique"
    varchar familyId
    varchar deviceName "nullable"
    timestamp expiresAt
    timestamp lastUsedAt "nullable"
    timestamp revokedAt "nullable"
    timestamp createdAt
  }

  audit_log {
    int id PK
    int workspaceId FK "nullable"
    int actorUserId FK "nullable"
    varchar action
    varchar targetType
    varchar targetId "nullable"
    jsonb metadata "nullable"
    timestamp createdAt
  }
```

## Conceitual
- Categoria classifica lancamentos, define tipo (income/expense) e orcamento mensal.
- Metodo pagamento define meio e dados cartao quando aplicavel.
- Lancamento registra entradas/saidas por data, valor e grupo (fixo/variavel/parcelado/entrada).
- Recorrencia define lancamento mensal recorrente (fixo ou parcelado), gera transacoes.
- Meta financeira recebe aportes que somam valor atual.
- Reserva: container unico emergencia + aportes.
- Investimento: conta investimento + aportes.
- Workspace: um "lar". Dono de todos os dados financeiros (categorias, metodos, lancamentos, recorrencias, metas, reserva, investimentos). Aportes herdam o workspace do pai.
- Vinculo (`workspace_members`): liga usuario a workspace. Na v2.0.0 cada usuario pertence a exatamente um workspace.
- Grupo de acesso: conjunto de permissoes dentro de um workspace. Usuario recebe permissoes so pelos grupos a que pertence.
- Admin da plataforma (`users.isAdmin`): unico que pode criar workspace novo (ao convidar). Gerir acessos de outro workspace fica fora da v2.0.0: cada workspace e gerido por quem tem `access.manage` nele.
- Refresh token: credencial longa e rotativa de um dispositivo (PWA ou app), guardada so como hash.
- Trilha de auditoria (`audit_log`): registro de quem fez o que, quando e em quem, para acoes de acesso e conta.

## Logico (tabelas e campos)
- categories: id, name, kind, monthlyBudgetCents.
- payment_methods: id, name, type, isCard, paidInMonth, closingDay, dueDay.
- transactions: id, date, description, type, amountCents, categoryId, paymentMethodId, group, installmentGroupId, installmentIndex, installmentTotal, recurrenceId.
- transactions (pagamento): isPaid (default false), paidAt (nullable).
- recurrences: id, description, type, group, amountCents, categoryId, paymentMethodId, startDate, endDate, dayOfMonth, installmentTotal, status.
- goals: id, name, targetCents.
- goal_contributions: id, goalId, date, amountCents.
- reserves: id, name.
- reserve_contributions: id, reserveId, date, amountCents.
- investments: id, name.
- investment_contributions: id, investmentId, date, amountCents.
- workspaceId (FK `workspaces.id`, NOT NULL apos migracao) em: categories, payment_methods, transactions, recurrences, goals, reserves, investments. Tabelas de aportes nao recebem a coluna: herdam do pai.

### Acesso e multiusuario (v2.0.0)
- workspaces: id, name, createdAt.
- workspace_members: id, workspaceId, userId (unico: um workspace por usuario na v2.0.0), role, createdAt.
- users (colunas novas): status (default `active`), lastLoginAt (nullable). `isAdmin` existente passa a significar admin da plataforma.
- access_groups: id, workspaceId, name (unico por workspace), isSystem (grupos iniciais nao podem ser excluidos), createdAt.
- access_group_permissions: id, groupId, permission (unico por grupo). Valor vem do catalogo de permissoes.
- user_access_groups: id, userId, groupId (par unico).
- refresh_tokens: id, userId, tokenHash (sha-256, unico), familyId, deviceName, expiresAt, lastUsedAt, revokedAt, createdAt. Indices em userId e familyId. SQL versionado: `migrations/0002_refresh_tokens.sql` (`DEV-436`).
- audit_log: id, workspaceId, actorUserId, action, targetType, targetId, metadata (jsonb, sem segredos), createdAt. Indice em workspaceId. SQL versionado: `migrations/0003_audit_log.sql` (`DEV-445`). Edicao guarda `metadata.mudancas` com o antes e o depois de cada campo.
- tokens (existente, convite e reset de senha): sem mudanca. Convite passa a carregar workspace e grupo de destino em colunas novas `workspaceId` (nullable: nulo = criar workspace novo) e `groupId` (nullable), mais `workspaceName` (nullable, nome do workspace novo).

## Relacoes e cardinalidade
- categories 1 -> 0..N transactions (categoryId opcional).
- payment_methods 1 -> 0..N transactions (paymentMethodId opcional).
- recurrences 1 -> 0..N transactions (recurrenceId opcional).
- goals 1 -> 0..N goal_contributions (obrigatorio).
- reserves 1 -> 0..N reserve_contributions (obrigatorio).
- investments 1 -> 0..N investment_contributions (obrigatorio).
- workspaces 1 -> 0..N tabelas financeiras (workspaceId obrigatorio).
- workspaces 1 -> 1..N workspace_members; users 1 -> 0..1 workspace_members (v2.0.0).
- workspaces 1 -> 0..N access_groups; access_groups 1 -> 0..N access_group_permissions.
- users N <-> N access_groups via user_access_groups (grupo e usuario do mesmo workspace).
- users 1 -> 0..N refresh_tokens (cascade ao excluir usuario).
- audit_log referencia ator e workspace com `set null` ao excluir (historico preservado).

## Enumeracoes principais
- transactions.type: entry | exit.
- transactions.group: fixed | variable | installment | entry.
- payment_methods.type: cash | transfer | debit | credit_card | other.
- categories.kind: income | expense.
- recurrences.type: entry | exit.
- recurrences.group: fixed | installment | entry.
- recurrences.status: active | paused.
- users.status: active | blocked.
- workspace_members.role: owner | member (posse do workspace; nao define permissao).
- access_group_permissions.permission: catalogo abaixo.
- audit_log.action: ver API_CONTRACT (Acessos e conta).

## Catalogo de permissoes (v2.0.0)
- Leitura e escrita por recurso financeiro: `categories.read`, `categories.write`, `payment_methods.read`, `payment_methods.write`, `transactions.read`, `transactions.write`, `recurrences.read`, `recurrences.write`, `goals.read`, `goals.write`, `reserve.read`, `reserve.write`, `investments.read`, `investments.write`.
- Resumos (Visao do Mes, Panorama Anual) exigem `transactions.read`.
- Gestao de acessos: `access.manage` (usuarios, grupos, permissoes e trilha de auditoria do proprio workspace).
- `*.write` implica o `*.read` do mesmo recurso.

## Grupos iniciais (criados em todo workspace, `isSystem = true`)
- Administrador: todas as permissoes, incluindo `access.manage`.
- Membro: leitura e escrita de todos os recursos financeiros; sem `access.manage`.
- Leitor: so `*.read`.

## Regras de multiusuario (dados)
- Toda linha financeira pertence a um workspace; nenhuma consulta financeira roda sem filtro por `workspaceId`.
- `workspaceId` vem do vinculo do usuario autenticado, nunca do corpo da requisicao.
- Barreira de isolamento (decisao 2026-12-12, DEV-437): filtro na aplicacao, sem RLS no Postgres na v2.0.0. Toda funcao financeira de `server/storage.ts` exige `workspaceId` (o TypeScript nao compila sem ele) e o workspace e resolvido num ponto unico (`server/workspace.ts`); os testes de isolamento (DEV-438) cobrem cada rota. RLS ficou de fora porque o app usa um unico role dono das tabelas (que ignora RLS sem `FORCE ROW LEVEL SECURITY`) e um pool compartilhado: exigiria `SET LOCAL` do workspace numa transacao em toda requisicao, com risco de configuracao vazar entre conexoes do pool, e politicas tambem para o role `report_readonly`. Reavaliar se surgir acesso ao banco fora do backend ou muitos workspaces.
- Referencias cruzadas ficam no mesmo workspace (ex: categoria e metodo de um lancamento sao do mesmo workspace do lancamento).
- Enquanto tiver membros, workspace tem ao menos um `owner` e ao menos um membro no grupo Administrador.
- Usuario `blocked` nao autentica; ao bloquear, sessoes e refresh tokens do usuario sao revogados.
- Excluir usuario remove vinculo, grupos, sessoes e refresh tokens; dados financeiros ficam no workspace.
- Workspace sem membros nao e excluido automaticamente (fora do escopo da v2.0.0).

## Regras de tokens (dados)
- Refresh token: valor aleatorio entregue uma vez ao cliente; banco guarda so o hash.
- Rotacao: cada uso cria token novo na mesma `familyId` e marca o anterior com `revokedAt`.
- Reuso de token ja revogado revoga toda a familia (sinal de roubo).
- Validade: 30 dias desde a emissao, renovada a cada rotacao. Access token nao e guardado no banco.

## Regras de recorrencia (dados)
- Recorrencia = template; transacoes = fonte verdade para relatorios.
- Geracao transacoes: automatica no CRUD recorrencias (create/update), por grupo/datas/status.
- Edicoes afetam so ocorrencias futuras.
- Delete: remove template + limpa transacoes vinculadas nao pagas (preserva pagas).
- Parcelamento: group = installment, endDate e installmentTotal obrigatorios.
- Receita: type = entry e group = entry.
- dayOfMonth > ultimo dia mes usa ultimo dia mes.
- Recorrencia fixa longa usa endDate = null (ex: aluguel, internet).
- endDate nulo: geracao cobre 24 meses a partir de startDate.
- Reajuste valor: criar nova recorrencia com novo amountCents e startDate, pausar anterior (preserva historico).

## Regras de pagamento (dados)
- So `transactions.type = exit` pode ser marcado pago.
- `transactions.type = entry` exige `isPaid = false` e `paidAt = null` (backend auto-limpa se tipo alterado).

## Migracao multiusuario (v2.0.0)
- SQL versionado no repositorio, nunca `db:push` em producao (ver RUNBOOK, excecao aprovada em 2026-12-12).
- Ordem: criar tabelas novas; criar workspace "Familia"; vincular todos os usuarios atuais (owner = quem tem `isAdmin`); criar os grupos iniciais; usuarios com `isAdmin = true` ou `owner` no grupo Administrador e os demais no grupo Membro (acesso financeiro atual preservado); preencher `workspaceId` em todas as linhas financeiras e nos convites pendentes (`tokens` tipo `invite`, grupo Membro); so entao aplicar `NOT NULL` e FKs.
- Aceite: contagem de linhas por tabela igual antes e depois; nenhuma linha financeira com `workspaceId` nulo.
- Arquivos (pasta `migrations/`, ver `migrations/README.md`), na ordem:
  - `0001_multiusuario_workspaces.sql` (DEV-435): tabelas `workspaces` e `workspace_members`, `users.status`/`lastLoginAt`, workspace "Familia", vinculo de todos os usuarios atuais, `workspaceId` NOT NULL + FK + indice nas 7 tabelas financeiras. Se nenhum usuario tiver `isAdmin`, o mais antigo vira `owner`.
  - `0002_refresh_tokens.sql` (DEV-436): tabela `refresh_tokens` com indices; nao toca dados existentes.
  - `0003_audit_log.sql` (DEV-445): tabela `audit_log` com indice em `workspace_id`; FKs com `set null`; nao toca dados existentes. Precisa da 0001 (tabela `workspaces`).
  - `0004_grupos_de_acesso.sql` (DEV-443): tabelas `access_groups`, `access_group_permissions` e `user_access_groups`; colunas `workspace_id`, `group_id` e `workspace_name` em `tokens`; grupos iniciais em todo workspace; cada membro sem grupo entra no Administrador (se `owner` ou `isAdmin`) ou no Membro; convites pendentes ganham o workspace de quem convidou e o grupo Membro. Nao altera nem apaga dados. Precisa da 0001. O codigo anterior a DEV-443 funciona com o banco ja migrado; o codigo da DEV-443 nao funciona sem ela.
- Verificacao: `scripts/db/contagem_linhas.sql` (antes e depois), `scripts/db/verificar_0001.sql` e `scripts/db/verificar_0004.sql`.

## Migracao incremental (dados)
- Manter installmentGroupId, installmentIndex, installmentTotal como legado.
- Adicionar recurrenceId opcional em transactions para novos recorrentes.
- Gerar recurrences de installmentGroupId so quando dados consistentes.
- Preencher recurrenceId em transacoes migradas sem alterar valores existentes.