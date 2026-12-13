# Migração v2.0.0 em produção: backup, ensaio, execução e rollback

How-to da `DEV-439` para a execução da `DEV-442`. Quem executa em produção é só o Luan
(`docs/canonicos/RUNBOOK.md`, exceção v2.0.0). Agentes preparam e ensaiam; não acessam
o banco de produção.

Resumo do ensaio feito com dados de teste em 12/12/2026: `docs/logs/TEST_LOG.md`.

## 0. O que muda e por que a ordem importa

A janela aplica **todas as migrações da pasta `migrations/`, em ordem crescente**, com
`scripts/db/aplicar_migracoes.sh`. Hoje são estas; quando a `0003` da `DEV-445` (e outras) entrar
no `main`, o mesmo passo a passo aplica também, sem mudar nada aqui:

| Script | O que faz | Mexe em dados? |
|---|---|---|
| `migrations/0001_multiusuario_workspaces.sql` (DEV-435) | `workspaces`, `workspace_members`, `users.status`, `users.last_login_at`, `workspace_id` NOT NULL nas 7 tabelas financeiras; tudo no workspace "Família" | Só preenche `workspace_id`; nenhuma linha some |
| `migrations/0002_refresh_tokens.sql` (DEV-436) | Tabela `refresh_tokens` | Não |
| `migrations/0003_audit_log.sql` (DEV-445) | Tabela `audit_log` (trilha de auditoria de acessos) | Não |
| `migrations/0004_grupos_de_acesso.sql` (DEV-443) | Grupos de acesso e permissões; colunas novas em `tokens` | Só acrescenta: cria os grupos iniciais, põe cada usuário num grupo e preenche o destino dos convites pendentes |

Cada migração roda numa transação única e é idempotente: se der erro no meio, o Postgres desfaz
aquele arquivo inteiro, e as que já foram aplicadas rodam de novo sem alterar nada. Por isso
"aplicar as pendentes" é simplesmente aplicar a pasta inteira em ordem. O script para no
primeiro erro e diz em qual arquivo parou.

Código e banco andam juntos (confirmado no ensaio):

- **Código da v2 sobre banco sem migração:** login dá erro 500 (`column "status" does not exist`).
  O `main` já tem esse código desde o merge do PR #11. **Não faça Redeploy de produção antes da
  janela.** Hoje produção ainda roda a versão anterior e o login funciona, então o deploy do
  Coolify está manual; mantenha assim até a janela.
- **Código da v1 sobre banco migrado:** lê, mas toda criação dá erro 500 (`workspace_id` NOT NULL).
  Então o rollback é sempre banco **e** código.
- **Para voltar o código antigo no Coolify,** use a aba Rollback (imagem anterior) ou um deploy
  fixando o commit anotado em 1.1. Não use Deploy/Redeploy do `main` para isso: ele traz a v2.

## 1. Antes da janela (dias antes)

### 1.1 Anotar o que está no ar
- No Coolify, anote o commit que está em produção (é para onde o código volta no rollback).
- Anote a versão e a imagem do Postgres de produção (por exemplo `postgres:16-alpine`). No VPS
  (`ssh root@31.97.240.105`):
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
Na raiz do repositório, com o `main` que vai para produção na janela (o ensaio e a janela usam
o mesmo commit, então a mesma lista de migrações; se a `0003` entrar depois do ensaio, ensaie de
novo). Use a mesma imagem do Postgres de produção anotada em 1.1 no lugar de `postgres:16`.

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
Tem que terminar com `ENSAIO OK`. Ele aplica a pasta `migrations/` inteira em ordem, como a
janela. Confira também, no mesmo container, o script que a janela usa (só lista, não aplica):
```powershell
docker exec financa-ensaio sh /repo/scripts/db/aplicar_migracoes.sh /repo/migrations --listar
``` Ele confere: contagem igual nas 12 tabelas, scripts
idempotentes (aplica duas vezes), `verificar_0001.sql` com tudo zero, 1 workspace, um vínculo
por usuário e ao menos um owner. Guarde `ensaio-saida\contagem_antes.txt`: é a referência da janela.

**c) Schema igual ao código.** Só contra a cópia:
```powershell
$env:DATABASE_URL="postgres://postgres:ensaio@localhost:5434/ensaio"
npx drizzle-kit push      # esperado: "No changes detected". Se listar mudanças, pare e me chame.
```

**d) App da v2 sobre a cópia migrada.**
```powershell
$env:PORT="3102"; $env:ACCESS_TOKEN_SECRET="<qualquer valor com 32 caracteres ou mais, só para o ensaio>"
npx tsx server/index.ts      # em outro terminal:
$env:APP_URL="http://localhost:3102"
node scripts\db\ensaio\smoke_dados.mjs > ..\impressao_v2.json
Compare-Object (Get-Content ..\impressao_v1.json) (Get-Content ..\impressao_v2.json)   # sem saída = iguais
```
Entre também pelo navegador em `http://localhost:3102` com os dois usuários.

**e) Limpeza.** `docker rm -f financa-ensaio` e `git worktree remove ..\financa-v1`.

## 2. Na janela (DEV-442)

Combine o horário com quem usa o app: ele fica fora do ar por alguns minutos. No ensaio com dados
de teste (460 transações), cada migração levou menos de 0,1 s.

A ordem é fixa: **backup → migração → `ACCESS_TOKEN_SECRET` → redeploy → verificação.** O
**deploy só acontece na etapa 4**, depois de `MIGRACOES OK` e da variável salva. Cada etapa diz o
que fazer se der errado; o detalhe dos planos A e B está na seção 3.

### Antes de começar
- No Coolify, confirme que o deploy automático continua desligado e anote o commit e a imagem
  que estão no ar (é para onde o código volta no rollback).
- **Pare a aplicação** no Coolify, para ninguém gravar durante backup e migração.

Se precisar desistir antes da etapa 2: o banco não mudou. Volte o app antigo pela aba Rollback do
Coolify (não pelo Deploy do `main`).

### Etapa 1. Backup
Mesmos comandos de 1.2, com nome `financa_pre_v2_<data>.dump`. Copie para o Windows e confira o
hash. **Sem backup conferido, não continue.**

- **Se der errado:** nada mudou no banco. Volte o app antigo pela aba Rollback e remarque a janela.

### Etapa 2. Migração (todas as pendentes, em ordem)
Leve a pasta de migrações e os scripts do commit que vai para produção para dentro do container:
```powershell
ssh root@31.97.240.105 "mkdir -p /root/migracao-v2"
scp -r migrations scripts\db root@31.97.240.105:/root/migracao-v2/
```
No VPS:
```bash
docker cp /root/migracao-v2/. <container-postgres>:/tmp/v2/
# $P vale para esta sessao do terminal; defina de novo se reconectar (usado tambem no rollback).
P='psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -X -v ON_ERROR_STOP=1'
BANCO=$(docker exec <container-postgres> sh -c 'echo "$POSTGRES_DB"'); echo "$BANCO"

# Contagem antes (tem que bater com a do ensaio, salvo lancamentos feitos desde entao)
docker exec <container-postgres> sh -c "$P -f /tmp/v2/db/contagem_linhas.sql" | tee /root/migracao-v2/antes.txt

# Lista o que vai ser aplicado (nao aplica nada). Confira com a lista do ensaio.
docker exec <container-postgres> sh /tmp/v2/db/aplicar_migracoes.sh /tmp/v2/migrations --listar

# Aplica todas, em ordem, parando no primeiro erro
docker exec -e CONFIRMO_BANCO="$BANCO" <container-postgres> sh /tmp/v2/db/aplicar_migracoes.sh /tmp/v2/migrations | tee /root/migracao-v2/aplicar.txt
```
Tem que terminar com `MIGRACOES OK`. Avisos `NOTICE ... already exists, skipping` são normais
quando uma migração já estava aplicada. Depois, confira:
```bash
docker exec <container-postgres> sh -c "$P -f /tmp/v2/db/contagem_linhas.sql" | tee /root/migracao-v2/depois.txt
diff /root/migracao-v2/antes.txt /root/migracao-v2/depois.txt && echo "contagens iguais"
docker exec <container-postgres> sh -c "$P -f /tmp/v2/db/verificar_0001.sql"   # 5 primeiras linhas = 0
```
Se a `0003` (ou outra) trouxer um script de conferência próprio em `scripts/db/`, rode também.
Com a `0004` (DEV-443): `docker exec <container-postgres> sh -c "$P -f /tmp/v2/db/verificar_0004.sql"` (7 primeiras linhas = 0; o resumo mostra os grupos e quantos membros cada um tem).

- **Se parar na `0001`:** a `0001` foi desfeita e o banco está como antes. Volte o app antigo pela
  aba Rollback e me chame.
- **Se parar numa migração depois da `0001`:** as anteriores ficaram aplicadas e o código antigo
  não grava nesse banco. **Plano A** (restaurar o backup da etapa 1) e app antigo pela aba Rollback.
- **Se a contagem ou o `verificar_0001` não bater:** não siga. Plano A e app antigo.

### Etapa 3. Criar `ACCESS_TOKEN_SECRET` no Coolify
Gere o valor no VPS e cole direto na variável `ACCESS_TOKEN_SECRET` da aplicação no Coolify (não
salve em arquivo nem mande por mensagem):
```bash
openssl rand -base64 48
```
Precisa ter **32 caracteres ou mais**: com menos, a aplicação não sobe (confirmado no ensaio). A
variável só passa a valer no deploy da etapa 4. Se ela faltar, o app sobe derivando a chave do
`SESSION_SECRET` (também confirmado), mas o combinado da DEV-436 é ter a própria.

- **Se der errado:** essa etapa não mexe no banco. Valor curto ou colado errado: corrija e siga.
  Para desfazer, apague a variável; os tokens emitidos com ela deixam de valer, e o login web
  (cookie) não é afetado.

### Etapa 4. Redeploy
Agora, e só agora, faça o Deploy do `main` no Coolify (o mesmo commit do ensaio) e acompanhe o log
até a aplicação subir.

- **Se o build ou o deploy falhar:** o banco já está migrado e o código antigo não grava nele.
  Corrija e faça o deploy de novo com o app fora do ar, ou, se não der, **Plano A** e app antigo
  pela aba Rollback. Não deixe o app antigo no ar sobre o banco migrado.

### Etapa 5. Verificação
1. Os dois usuários entram e veem os mesmos dados de antes (confira os totais do mês atual e do
   Panorama Anual com o que estava na tela antes da janela).
2. Crie e apague um lançamento de teste.
3. `curl -I https://meucontrole.cloud` com os cabeçalhos de segurança; console do navegador sem erro.
4. No iPhone, abra o PWA e entre (é o que usa o token novo).

- **Se algo estiver errado e ninguém lançou nada desde o deploy:** **Plano A** e app antigo.
- **Se já houver lançamentos novos que não podem se perder:** **Plano B**, com sua aprovação na hora.

### Depois
- Registre em `docs/logs/PDCA_LOG.md`: hora, nome e hash do backup, a saída de `aplicar.txt`,
  contagens e resultado.
- Deixe o deploy automático desligado até a v2.0.0 terminar (cada migração nova volta a passar por
  esta janela). Guarde o backup da janela por pelo menos 30 dias.

## 3. Rollback

| Etapa onde parou | Banco | Código | Plano |
|---|---|---|---|
| Antes de começar ou etapa 1 | Não mudou | Aba Rollback do Coolify | Nada a desfazer no banco |
| Etapa 2, erro na `0001` | Não mudou (desfeita) | Aba Rollback | Nada a desfazer no banco |
| Etapa 2, erro depois da `0001`, ou conferência não bate | Parcialmente migrado | Aba Rollback | **A** |
| Etapa 3 | Não mexe no banco | Não muda | Corrigir ou apagar a variável |
| Etapa 4, deploy falhou | Migrado | Corrigir e redeployar, ou aba Rollback | Se voltar o código, **A** |
| Etapa 5, sem lançamentos novos | Migrado | Aba Rollback | **A** |
| Etapa 5, com lançamentos novos que não podem se perder | Migrado | Aba Rollback | **B**, com aprovação na hora |

Pare a aplicação antes de mexer no banco. O código volta para o commit anotado no início da janela.

### Plano A: restaurar o backup da janela
Serve para qualquer combinação de migrações aplicadas (inclusive a `0003` no futuro).

Opção A1, sem apagar nada (recomendada): restaurar num banco novo e trocar o `DATABASE_URL`.
```bash
docker cp /root/backups/financa_pre_v2_<...>.dump <container-postgres>:/tmp/restore.dump
docker exec <container-postgres> sh -c 'createdb -U "$POSTGRES_USER" financa_restaurado && pg_restore -U "$POSTGRES_USER" -d financa_restaurado --no-owner --no-privileges --exit-on-error /tmp/restore.dump'
```
No Coolify, troque só o nome do banco no fim do `DATABASE_URL` por `financa_restaurado` e volte o
código antigo. O banco migrado fica intacto para análise.

Opção A2, no mesmo banco (apaga o schema migrado):
```bash
docker exec <container-postgres> sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -v ON_ERROR_STOP=1 -c "DROP SCHEMA public CASCADE; CREATE SCHEMA public;" && pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" --no-owner --no-privileges --exit-on-error /tmp/restore.dump'
```
Nos dois casos: contagem com `contagem_linhas.sql` igual a `antes.txt`, e login dos dois usuários.
Lançamentos feitos entre a migração e o rollback se perdem no plano A.

### Plano B: scripts de volta (mantém lançamentos novos)
Não estão na exceção do RUNBOOK: só com sua aprovação explícita na hora. Rodam na ordem
**inversa** das migrações aplicadas (veja `aplicar.txt`):
```bash
docker exec <container-postgres> sh -c "$P -f /tmp/v2/migrations/rollback/0004_grupos_de_acesso_down.sql"   # se a 0004 foi aplicada
docker exec <container-postgres> sh -c "$P -f /tmp/v2/migrations/rollback/0003_audit_log_down.sql"
docker exec <container-postgres> sh -c "$P -f /tmp/v2/migrations/rollback/0002_refresh_tokens_down.sql"
docker exec <container-postgres> sh -c "$P -f /tmp/v2/migrations/rollback/0001_multiusuario_workspaces_down.sql"
```
O `0001_down` recusa (sem mudar nada) se houver mais de um workspace ou usuário bloqueado.
Se uma migração aplicada não tiver script de volta em `migrations/rollback/`, o plano B não serve:
use o A. Depois: contagem, código antigo, login dos dois usuários.
