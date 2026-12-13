# Migracoes SQL versionadas (v2.0.0)

A partir da v2.0.0 mudancas de schema que mexem em dados existentes sao feitas por
SQL versionado nesta pasta, revisado em PR. `npm run db:push` continua proibido em
producao (ver `docs/canonicos/RUNBOOK.md`).

## Convencao
- Nome: `NNNN_descricao.sql` (ex: `0001_multiusuario_workspaces.sql`). Aplicar em ordem crescente.
- Cada arquivo roda numa transacao unica (`BEGIN`/`COMMIT`) e e idempotente: rodar de novo nao altera nada.
- Toda migracao nova tambem precisa ser idempotente: a janela reaplica a pasta inteira em ordem (`scripts/db/aplicar_migracoes.sh`), entao as ja aplicadas rodam de novo. E deve trazer o script de volta em `rollback/` (plano B do rollback).
- Nomes de constraints e indices seguem o padrao do Drizzle, para `shared/schema.ts` e banco migrado ficarem iguais (`drizzle-kit push` sobre o banco migrado responde "No changes detected").

## Arquivos
| Arquivo | Issue | O que faz |
|---|---|---|
| `0001_multiusuario_workspaces.sql` | DEV-435 | `workspaces`, `workspace_members`, `users.status`, `users.last_login_at`, `workspace_id` NOT NULL nas 7 tabelas financeiras; tudo no workspace "Família" |
| `0002_refresh_tokens.sql` | DEV-436 | `refresh_tokens` (login por token do PWA/app), indices em `user_id` e `family_id`; nao toca dados existentes |
| `0003_audit_log.sql` | DEV-445 | `audit_log` (trilha de auditoria de acessos), indice em `workspace_id`; nao toca dados existentes; volta em `rollback/0003_audit_log_down.sql` |
| `0004_grupos_de_acesso.sql` | DEV-443 | `access_groups`, `access_group_permissions`, `user_access_groups`, colunas `workspace_id`/`group_id`/`workspace_name` em `tokens`; grupos iniciais (Administrador, Membro, Leitor) em todo workspace; membro sem grupo vai para o Administrador (`owner` ou `isAdmin`) ou o Membro; convites pendentes ganham workspace e grupo Membro. Conferencia: `scripts/db/verificar_0004.sql`. Volta em `rollback/0004_grupos_de_acesso_down.sql`. Aplicar antes de subir o codigo da DEV-443 (o codigo anterior funciona com ela aplicada) |

## Como aplicar (local ou copia descartavel)
```bash
psql "$DATABASE_URL" -f scripts/db/contagem_linhas.sql        # antes
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f migrations/0001_multiusuario_workspaces.sql
psql "$DATABASE_URL" -f scripts/db/contagem_linhas.sql        # depois: deve bater com o antes
psql "$DATABASE_URL" -f scripts/db/verificar_0001.sql         # toda linha "problemas" = 0
```

Aplicar todas as migracoes da pasta, em ordem, parando no primeiro erro (e o que a janela de producao usa, dentro do container do Postgres; exige `CONFIRMO_BANCO` com o nome do banco):
```bash
CONFIRMO_BANCO=<banco> sh scripts/db/aplicar_migracoes.sh migrations            # usa PGUSER/PGDATABASE ou POSTGRES_USER/POSTGRES_DB
sh scripts/db/aplicar_migracoes.sh migrations --listar                             # so mostra a ordem
```

Ensaio completo numa copia (contagem antes, todos os `NNNN_*.sql` em ordem, reaplicacao, contagem depois e verificacoes) num comando: `scripts/db/ensaio/ensaio_migracao.sh` (so aceita banco local).

## Rollback (`rollback/`)
| Arquivo | Desfaz |
|---|---|
| `rollback/0004_grupos_de_acesso_down.sql` | `0004` (remove grupos, permissoes, vinculos e as colunas novas de `tokens`) |
| `rollback/0003_audit_log_down.sql` | `0003` (remove `audit_log`; a trilha de auditoria se perde) |
| `rollback/0002_refresh_tokens_down.sql` | `0002` (remove `refresh_tokens`) |
| `rollback/0001_multiusuario_workspaces_down.sql` | `0001`, mantendo lancamentos novos; recusa se houver mais de um workspace ou usuario bloqueado |

Rodar na ordem inversa (0004, 0003, 0002, depois 0001). O rollback padrao e restaurar o backup; os scripts de volta sao o plano B e exigem aprovacao do Luan na hora (fora da excecao do RUNBOOK).

Em producao: so o Luan executa, depois de backup e ensaio em copia (DEV-439), na janela da DEV-442. Passo a passo completo, com backup e rollback: `docs/MIGRACAO_V2_PRODUCAO.md`.
