# Migracoes SQL versionadas (v2.0.0)

A partir da v2.0.0 mudancas de schema que mexem em dados existentes sao feitas por
SQL versionado nesta pasta, revisado em PR. `npm run db:push` continua proibido em
producao (ver `docs/canonicos/RUNBOOK.md`).

## Convencao
- Nome: `NNNN_descricao.sql` (ex: `0001_multiusuario_workspaces.sql`). Aplicar em ordem crescente.
- Cada arquivo roda numa transacao unica (`BEGIN`/`COMMIT`) e e idempotente: rodar de novo nao altera nada.
- Nomes de constraints e indices seguem o padrao do Drizzle, para `shared/schema.ts` e banco migrado ficarem iguais (`drizzle-kit push` sobre o banco migrado responde "No changes detected").

## Arquivos
| Arquivo | Issue | O que faz |
|---|---|---|
| `0001_multiusuario_workspaces.sql` | DEV-435 | `workspaces`, `workspace_members`, `users.status`, `users.last_login_at`, `workspace_id` NOT NULL nas 7 tabelas financeiras; tudo no workspace "Família" |
| `0002_refresh_tokens.sql` | DEV-436 | `refresh_tokens` (login por token do PWA/app), indices em `user_id` e `family_id`; nao toca dados existentes |
| `0003_audit_log.sql` | DEV-445 | `audit_log` (trilha de auditoria de acessos), indice em `workspace_id`; nao toca dados existentes; volta em `rollback/0003_audit_log_down.sql` |

Proxima da release (numerar na ordem de merge): grupos de acesso e colunas novas em `tokens` (DEV-443).

## Como aplicar (local ou copia descartavel)
```bash
psql "$DATABASE_URL" -f scripts/db/contagem_linhas.sql        # antes
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f migrations/0001_multiusuario_workspaces.sql
psql "$DATABASE_URL" -f scripts/db/contagem_linhas.sql        # depois: deve bater com o antes
psql "$DATABASE_URL" -f scripts/db/verificar_0001.sql         # toda linha "problemas" = 0
```

Em producao: so o Luan executa, depois de backup e ensaio em copia (DEV-439), na janela da DEV-442.
