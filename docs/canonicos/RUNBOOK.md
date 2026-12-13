# Runbook

## Ordem de trabalho
1. Leia `AGENTS.md` para fluxo PDCA e engenharia de contexto.
2. Consulte `docs/INDEX.md` para mapa da documentacao.
3. Leia `README.md` para entender estrutura.
4. Leia `docs/canonicos/CONTEXT.md` e `docs/canonicos/RULES.md`.
5. Escolha prompt em `docs/PROMPTS/`.
6. Abra projeto e issues no Linear via MCP para registrar escopo, riscos e dependencias.
7. Execute tarefa respeitando `docs/canonicos/UX_BLUEPRINT.md` e `docs/canonicos/API_CONTRACT.md`.
8. Se requisitos mudarem, atualize documentos canonicos antes do codigo.

## Uso do ambiente
- Guia operacional: `docs/USAGE.md`.

## Uso diario
- Front-end segue `docs/canonicos/UX_BLUEPRINT.md`.
- Back-end segue `docs/canonicos/API_CONTRACT.md`.
- Infra garante build e deploy sem tocar regra de negocio.
- Reviewer aponta desvios sem alterar arquivos.

## Deploy em VPS Hostinger com Coolify (workflow oficial)

Ambiente atual:
- VPS: Ubuntu 24.04 LTS
- Host Coolify: `31.97.240.105`
- Acesso SSH: `ssh root@31.97.240.105`

### Pre-requisitos
- Repositorio GitHub atualizado.
- `Dockerfile` no projeto (raiz ou subpasta).
- Token/API do Coolify configurados no MCP `coolify`.

### Guardrail obrigatorio (banco de producao)
- Banco de producao nao pode ser alterado neste fluxo.
- Antes do deploy, validar alvo:
  - Confirmar `DATABASE_URL`/`REPLIT_DB_URL` da sessao atual.
  - Se apontar para producao, bloquear comandos de escrita de banco.
- Comandos proibidos em producao:
  - `npm run db:push`
  - `npm run db:seed`
  - `tsx server/backfill_recorrencias.ts`
  - SQL manual com alteracao de dados/estrutura.
- Unica excecao vigente: migracao multiusuario da release v2.0.0 (secao abaixo).

### Excecao aprovada: migracao multiusuario v2.0.0 (2026-12-12)
Aprovada pelo Luan em 2026-12-12. Vale so para os scripts SQL versionados da release v2.0.0 abaixo; qualquer outro script ou alteracao em producao precisa de nova aprovacao explicita.

Escopo coberto:
1. Multiusuario: `workspaces`, `workspace_members`, `users.status`, `users.lastLoginAt`, `workspaceId` nas tabelas financeiras (workspace "Familia" com os dados atuais) — `DEV-435`.
2. Auth por token: `refresh_tokens` — `DEV-436`.
3. Grupos e auditoria: `access_groups`, `access_group_permissions`, `user_access_groups`, colunas novas em `tokens` e `audit_log` — `DEV-443`, `DEV-445`. Incluido por coerencia com a decisao de 12/12; confirmar no review do PR da DEV-434.

Regras da excecao:
- Forma: SQL versionado no repositorio (revisado em PR). Continua proibido em producao: `npm run db:push`, `npm run db:seed`, `tsx server/backfill_recorrencias.ts` e SQL manual fora dos scripts versionados.
- Quem executa em producao: somente o Luan. Agentes preparam, ensaiam e revisam; nao executam em producao.
- Antes de executar (`DEV-439`):
  1. Backup completo do banco de producao (`pg_dump`), guardado fora do servidor; testar a restauracao.
  2. Ensaio completo numa copia do banco (Postgres local/descartavel): rodar todos os scripts, conferir contagem de linhas por tabela antes e depois, subir a aplicacao sobre a copia e validar login dos usuarios atuais.
  3. Testes de isolamento entre workspaces verdes (`DEV-438`).
  4. Plano de rollback escrito (restaurar backup) e passo a passo revisado pelo Luan.
- Execucao (`DEV-442`): janela combinada; ordem fixa backup, migracao (todas as pendentes da pasta `migrations/`, em ordem, com `scripts/db/aplicar_migracoes.sh`), `ACCESS_TOKEN_SECRET` no Coolify, redeploy, verificacao. Deploy automatico do Coolify desligado ate a v2.0.0 terminar.
- Validacao pos-execucao: os dois usuarios atuais entram e veem os mesmos dados; contagens batem com o ensaio; nenhuma linha financeira com `workspaceId` nulo.
- Registro: resultado do ensaio em `docs/logs/TEST_LOG.md`; execucao em `docs/logs/PDCA_LOG.md`.
- Passo a passo (backup, ensaio com copia real, janela, validacao e rollback): `docs/MIGRACAO_V2_PRODUCAO.md`.
- Codigo e banco andam juntos: o codigo da v2 nao sobe sem a migracao, e o da v1 nao grava sobre o banco migrado. Nao fazer Redeploy de producao com o `main` da v2 antes da janela; no rollback, voltar banco e codigo.
- Scripts: pasta `migrations/` (convencao, ordem e comandos em `migrations/README.md`). Conferencia: `scripts/db/contagem_linhas.sql` antes e depois, e `scripts/db/verificar_0001.sql` apos a 0001.

### 1) Sincronizacao com GitHub
```powershell
git add .
git commit -m "Preparando para deploy"
git push origin main
```

### 2) Criar aplicacao no Coolify via MCP
Padrao:
- `build_pack='dockerfile'`
- `ports_exposes='3001'`
- Ambiente `production`
- Em Dockerfile, usar `npm ci --include=dev` no stage de build para evitar falha quando `NODE_ENV=production` for passado em build-time pelo Coolify.

Se app nova:
- criar projeto (se necessario)
- criar environment `production`
- criar app com `application action=create_public` apontando para repo

### 3) Deploy inicial via MCP
- Disparar `deploy` para UUID da aplicacao.
- Acompanhar status em `deployment action=get` ate `finished` (ou erro).
- Inspecionar logs de deploy para diagnosticar falhas.

### 3b) Fallback sem MCP (API do Coolify)
Usar apenas para disparar/monitorar deploy (nao altera `DATABASE_URL`, nao executa scripts de banco).

1) Obter `uuid` da aplicacao (por nome) via API:
```powershell
$env:COOLIFY_BASE_URL="http://31.97.240.105:8000"
$env:COOLIFY_ACCESS_TOKEN="<token>"

$base = $env:COOLIFY_BASE_URL.TrimEnd("/")
$api = "$base/api/v1"
$headers = @{ Authorization = "Bearer $env:COOLIFY_ACCESS_TOKEN" }

Invoke-RestMethod -Method Get -Uri "$api/applications" -Headers $headers |
  Where-Object { $_.name -eq "proj-financa-v1" } |
  Select-Object name, uuid, git_repository, git_branch
```

2) Disparar deploy por `uuid`:
```powershell
$uuid = "<uuid>"
Invoke-RestMethod -Method Get -Uri "$api/deploy?uuid=$uuid" -Headers $headers
```

3) Monitorar status ate `finished`:
```powershell
$deploymentUuid = "<deployment_uuid>"
Invoke-RestMethod -Method Get -Uri "$api/deployments/$deploymentUuid" -Headers $headers |
  Select-Object status, created_at, updated_at
```

### 4) DNS manual na Hostinger (acao do usuario)
MCP da Hostinger indisponivel:
1. Abrir painel Hostinger -> DNS / Nameservers.
2. Criar registro `A`.
3. Nome: subdominio (ex: `app`) ou `@`.
4. Valor: IP da VPS (`31.97.240.105`).

### 5) Dominio e SSL no Coolify
1. Tentar atualizar `fqdn` via MCP (`application action=update`).
2. Fallback proativo: se falhar, abrir pagina do app no Coolify:
`https://31.97.240.105:8000/project/[PROJECT-UUID]/environment/[ENV-NAME]/application/[APP-UUID]#configuration`
3. No campo **Domains**, salvar URL completa com HTTPS (ex: `https://seu-dominio.com`).
4. Executar **Redeploy**.

### 6) Banco de dados
- API exige `DATABASE_URL` (ou `REPLIT_DB_URL`).
- Recomendado: criar PostgreSQL no Coolify e usar `internal_db_url` como `DATABASE_URL`.
- Nao executar migracoes/escritas de banco em producao neste fluxo (excecao unica: migracao multiusuario v2.0.0, ver Guardrail).
- Se schema/provisionamento incorreto, abrir incidente de infra e tratar fora do deploy padrao.

### 7) Validacao final
- URL HTTP provisoria (Coolify/sslip) deve responder.
- URL HTTPS final (dominio) deve responder.
- Endpoint de API deve retornar resposta imediata (200/404), nunca timeout.

### 8) Cabecalhos de seguranca e SPA (DEV-418, DEV-431)
- O Express envia CSP, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy` e, em producao, HSTS. `x-powered-by` desligado. CORS desligado em producao (use `CORS_ORIGIN` so se houver front em outra origem).
- Validar: `curl -I https://meucontrole.cloud` deve listar os cabecalhos; console do navegador sem bloqueios de CSP.
- Auth por token (v2.0.0): o segredo de assinatura do access token fica na variavel `ACCESS_TOKEN_SECRET` no Coolify (minimo 32 caracteres, ex: `openssl rand -hex 32`), nunca no repositorio nem no bundle do cliente. Sem ela, o servidor deriva a chave do `SESSION_SECRET` (HMAC com rotulo fixo), entao o deploy nao quebra; o recomendado e definir a variavel propria. Trocar o segredo invalida todos os access tokens (refresh continua valido).
- `robots.txt` (`Disallow: /`) e `favicon.svg` vem de `client/public`. Rotas inexistentes ainda respondem 200 com a SPA (fallback `app.get("*")`); tratar 404 real so se necessario.
