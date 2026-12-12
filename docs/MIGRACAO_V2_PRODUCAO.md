# Migração v2.0.0 em produção: backup, ensaio, execução e rollback

How-to da `DEV-439` para a execução da `DEV-442`. Quem executa em produção é só o Luan
(`docs/canonicos/RUNBOOK.md`, exceção v2.0.0). Agentes preparam e ensaiam; não acessam
o banco de produção.

Resumo do ensaio feito com dados de teste em 12/12/2026: `docs/logs/TEST_LOG.md`.

## 0. O que muda e por que a ordem importa

| Script | O que faz | Mexe em dados? |
|---|---|---|
| `migrations/0001_multiusuario_workspaces.sql` (DEV-435) | `workspaces`, `workspace_members`, `users.status`, `users.last_login_at`, `workspace_id` NOT NULL nas 7 tabelas financeiras; tudo no workspace "Família" | Só preenche `workspace_id`; nenhuma linha some |
| `migrations/0002_refresh_tokens.sql` (DEV-436, PR #10) | Tabela `refresh_tokens` | Não |

Código e banco andam juntos (confirmado no ensaio):

- **Código da v2 sobre banco sem migração:** login dá erro 500 (`column "status" does not exist`).
  O `main` já tem esse código desde o merge do PR #11. Não faça Redeploy de produção antes da
  migração. Se o Coolify estiver com deploy automático do `main`, desligue (ou confira se já
  houve deploy depois do PR #11).
- **Código da v1 sobre banco migrado:** lê, mas toda criação dá erro 500 (`workspace_id` NOT NULL).
  Então o rollback é sempre banco **e** código.

Cada script roda numa transação única: se der erro no meio, o Postgres desfaz aquele script
inteiro e o banco fica como estava antes dele.

## 1. Antes da janela (dias antes)

### 1.1 Anotar o que está no ar
- No Coolify, anote o commit que está em produção (é para onde o código volta no rollback).
- Anote a versão do Postgres de produção. No VPS (`ssh root@31.97.240.105`):
  ```bash
  docker ps --format '{{.Names}}  {{.Image}}' | grep -i postgres   # nome do container do banco
  docker exec <container-postgres> postgres -V
  ```
- Confirme que o banco do container é o mesmo do `DATABASE_URL` da aplicação no Coolify
  (compare só o nome do banco no fim da URL; não copie a senha para lugar nenhum).

### 1.2 Backup de ensaio (só leitura em produção)
No VPS. O `pg_dump` do próprio container usa as credenciais do container; ninguém digita senha.
```bash
mkdir -p /root/backups
NOME=financa_ensaio_$(date +%Y%m%d_%H%M).dump
docker exec <container-postgres> sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc -Z 6 -f /tmp/backup.dump'
docker exec <container-postgres> pg_restore --list /tmp/backup.dump | grep -c "TABLE DATA"   # esperado 13 (12 tabelas + session); erro aqui = backup ruim
docker cp <container-postgres>:/tmp/backup.dump /root/backups/$NOME
docker exec <container-postgres> rm /tmp/backup.dump
sha256sum /root/backups/$NOME | tee /root/backups/$NOME.sha256
```
No Windows (PowerShell), traga para fora do servidor e confira o hash:
```powershell
New-Item -ItemType Directory -Force C:\backups\financa | Out-Null
scp root@31.97.240.105:/root/backups/financa_ensaio_*.dump* C:\backups\financa\
Get-FileHash -Algorithm SHA256 C:\backups\financa\financa_ensaio_*.dump   # igual ao .sha256
```
O dump fica fora do repositório. `*.dump` e `backups/` estão no `.gitignore`.

### 1.3 Ensaio com a cópia real (local, Docker Desktop)
Na raiz do repositório, com o `main` atualizado (PR #10 já mergeado, para a `0002` entrar).
Use a mesma versão major do Postgres de produção no lugar de `16`.

Em todo terminal deste ensaio, limpe `REPLIT_DB_URL` antes: a aplicação e o `drizzle-kit` usam
essa variável antes de `DATABASE_URL`, e ela não pode apontar para produção.
```powershell
Remove-Item Env:REPLIT_DB_URL -ErrorAction SilentlyContinue
```
```powershell
docker run -d --name financa-ensaio -e POSTGRES_PASSWORD=ensaio -e POSTGRES_DB=ensaio `
  -p 5434:5432 -v "${PWD}:/repo:ro" -v "C:\backups\financa:/backup:ro" postgres:16
Start-Sleep 5
docker exec financa-ensaio pg_restore -U postgres -d ensaio --no-owner --no-privileges --exit-on-error /backup/<arquivo>.dump
```

**a) O que os usuários veem antes (app da v1 sobre a cópia).** Opcional, mas é o que prova que
ninguém perde dado. Use o commit anotado em 1.1:
```powershell
git worktree add ..\financa-v1 <commit-em-producao>
cd ..\financa-v1; npm ci
$env:DATABASE_URL="postgres://postgres:ensaio@localhost:5434/ensaio"; $env:PORT="3101"
npx tsx server/index.ts      # deixe rodando; em outro terminal:
$env:APP_URL="http://localhost:3101"; $env:ENSAIO_USUARIOS="<email1>:<senha1>,<email2>:<senha2>"
node <pasta-do-repositorio>\scripts\db\ensaio\smoke_dados.mjs > ..\impressao_v1.json
```
As senhas ficam só na variável do terminal. Pare o servidor depois.

**b) Migração na cópia.** O script recusa host que não seja local:
```powershell
docker exec -e ENSAIO_COPIA_LOCAL=1 financa-ensaio bash /repo/scripts/db/ensaio/ensaio_migracao.sh "postgres:///ensaio?user=postgres" /tmp/saida
docker cp financa-ensaio:/tmp/saida .\ensaio-saida
```
Tem que terminar com `ENSAIO OK`. Ele confere: contagem igual nas 12 tabelas, scripts
idempotentes (aplica duas vezes), `verificar_0001.sql` com tudo zero, 1 workspace, um vínculo
por usuário e ao menos um owner. Guarde `ensaio-saida\contagem_antes.txt`: é a referência da janela.

**c) Schema igual ao código.** Só contra a cópia:
```powershell
$env:DATABASE_URL="postgres://postgres:ensaio@localhost:5434/ensaio"
npx drizzle-kit push      # esperado: "No changes detected". Se listar mudanças, pare e me chame.
```

**d) App da v2 sobre a cópia migrada.**
```powershell
$env:PORT="3102"; $env:ACCESS_TOKEN_SECRET="<qualquer valor longo só para o ensaio>"
npx tsx server/index.ts      # em outro terminal:
$env:APP_URL="http://localhost:3102"
node scripts\db\ensaio\smoke_dados.mjs > ..\impressao_v2.json
Compare-Object (Get-Content ..\impressao_v1.json) (Get-Content ..\impressao_v2.json)   # sem saída = iguais
```
Entre também pelo navegador em `http://localhost:3102` com os dois usuários.

**e) Limpeza.** `docker rm -f financa-ensaio` e `git worktree remove ..\financa-v1`.

## 2. Na janela (DEV-442)

Combine o horário com quem usa o app: ele fica fora do ar por alguns minutos.
No ensaio com dados de teste (460 transações), cada script levou menos de 0,1 s.

1. **Coolify:** deploy automático desligado; `ACCESS_TOKEN_SECRET` criada no app (DEV-436).
2. **Parar a aplicação** no Coolify (ninguém grava durante backup e migração).
3. **Backup da janela:** mesmos comandos de 1.2, com nome `financa_pre_v2_...dump`. Copie para o
   Windows e confira o hash antes de seguir. Sem backup conferido, não continue.
4. **Levar os scripts para o container:**
   ```powershell
   ssh root@31.97.240.105 "mkdir -p /root/migracao-v2"
   scp -r migrations scripts\db root@31.97.240.105:/root/migracao-v2/
   ```
   ```bash
   docker cp /root/migracao-v2/. <container-postgres>:/tmp/v2/
   # $P vale para esta sessao do terminal; defina de novo se reconectar (usado tambem no rollback).
   P='psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -X -v ON_ERROR_STOP=1'
   ```
5. **Contagem antes** (tem que bater com a do ensaio, salvo lançamentos feitos desde então):
   ```bash
   docker exec <container-postgres> sh -c "$P -f /tmp/v2/db/contagem_linhas.sql" | tee /root/migracao-v2/antes.txt
   ```
6. **Aplicar, em ordem:**
   ```bash
   docker exec <container-postgres> sh -c "$P -f /tmp/v2/migrations/0001_multiusuario_workspaces.sql"
   docker exec <container-postgres> sh -c "$P -f /tmp/v2/migrations/0002_refresh_tokens.sql"
   ```
   Se der erro na `0001`: nada mudou no banco. Religue a aplicação no commit antigo e me chame.
   Se der erro na `0002`: a `0001` ficou aplicada. Não suba o código antigo; veja a seção 3.
7. **Conferir:**
   ```bash
   docker exec <container-postgres> sh -c "$P -f /tmp/v2/db/contagem_linhas.sql" | tee /root/migracao-v2/depois.txt
   diff /root/migracao-v2/antes.txt /root/migracao-v2/depois.txt && echo "contagens iguais"
   docker exec <container-postgres> sh -c "$P -f /tmp/v2/db/verificar_0001.sql"   # 5 primeiras linhas = 0
   ```
8. **Redeploy** do `main` no Coolify e ligar a aplicação.
9. **Validar em produção:** os dois usuários entram e veem os mesmos dados de antes (confira os
   totais do mês atual e do Panorama Anual com o que estava na tela antes da janela);
   `curl -I https://meucontrole.cloud` com os cabeçalhos de segurança; console sem erro.
10. **Registrar** em `docs/logs/PDCA_LOG.md`: hora, nome do backup e hash, contagens, resultado.
11. Religue o deploy automático, se usava. Guarde o backup da janela por pelo menos 30 dias.

## 3. Rollback

Decida pelo que aconteceu depois da migração:

| Situação | Plano |
|---|---|
| Erro na `0001` | Nada a desfazer no banco. Ligar o app no commit antigo. |
| Erro na `0002`, ou problema logo após o deploy, sem lançamento novo | **Plano A** (restaurar backup) |
| App da v2 já recebeu lançamentos que não podem se perder | **Plano B** (scripts de volta), com sua aprovação na hora |

Nos dois planos o código volta para o commit anotado em 1.1 (no Coolify, Rollback para a imagem
anterior ou deploy fixando o commit). Pare a aplicação antes de mexer no banco.

### Plano A: restaurar o backup da janela
Opção A1, sem apagar nada (recomendada): restaurar num banco novo e trocar o `DATABASE_URL`.
```bash
docker cp /root/backups/financa_pre_v2_<...>.dump <container-postgres>:/tmp/restore.dump
docker exec <container-postgres> sh -c 'createdb -U "$POSTGRES_USER" financa_restaurado && pg_restore -U "$POSTGRES_USER" -d financa_restaurado --no-owner --no-privileges --exit-on-error /tmp/restore.dump'
```
No Coolify, troque só o nome do banco no fim do `DATABASE_URL` por `financa_restaurado` e faça
o deploy do commit antigo. O banco migrado fica intacto para análise.

Opção A2, no mesmo banco (apaga o schema migrado):
```bash
docker exec <container-postgres> sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -v ON_ERROR_STOP=1 -c "DROP SCHEMA public CASCADE; CREATE SCHEMA public;" && pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" --no-owner --no-privileges --exit-on-error /tmp/restore.dump'
```
Nos dois casos: contagem com `contagem_linhas.sql` igual a `antes.txt`, e login dos dois usuários.
Lançamentos feitos entre a migração e o rollback se perdem no plano A.

### Plano B: scripts de volta (mantém lançamentos novos)
Não estão na exceção do RUNBOOK: só com sua aprovação explícita na hora.
```bash
docker exec <container-postgres> sh -c "$P -f /tmp/v2/migrations/rollback/0002_refresh_tokens_down.sql"
docker exec <container-postgres> sh -c "$P -f /tmp/v2/migrations/rollback/0001_multiusuario_workspaces_down.sql"
```
O `0001_down` recusa (sem mudar nada) se houver mais de um workspace ou usuário bloqueado.
Depois: contagem, deploy do commit antigo, login dos dois usuários.
