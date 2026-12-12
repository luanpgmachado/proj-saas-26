# Rules

## Regras gerais
- Leia `docs/INDEX.md`, `docs/canonicos/CONTEXT.md`, `docs/canonicos/RULES.md` e `replit.md` antes de qualquer alteracao.
- Nao introduza funcionalidades ou comportamentos fora de `docs/canonicos/UX_BLUEPRINT.md` e `docs/canonicos/API_CONTRACT.md`.
- Nao misture visao, regra e execucao em mesmo arquivo.
- Produto desktop-first, interacao direta.
- Sem animacoes, modais ou efeitos nao descritos no blueprint UX.
- Mudanca de requisito = atualizar canonicos em `docs/`.
- Chat sempre PT-BR.
- UX e dominio de negocio: nomes novos em PT-BR.
- Contrato tecnico canonico (API/schema/campos): preservar naming tecnico para compatibilidade.

## Limites de responsabilidade
- Front-end: UI e comportamento do blueprint, sem alterar contrato API.
- Back-end: contrato API e modelo de dados, sem decidir UX.
- Infra: build, deploy, ambiente; sem alterar regra de negocio nem UX.
- Reviewer: aponta desvios entre implementacao e documentos; nao corrige.

## Regra de seguranca de dados (deploy)
- Regra canonica e checklist: `docs/canonicos/RUNBOOK.md` (Guardrail obrigatorio e Banco de dados).
- Proibido alterar banco producao neste fluxo. Excecao unica: migracao multiusuario da release v2.0.0, aprovada em 2026-12-12, com backup, ensaio em copia e execucao pelo Luan (detalhes no RUNBOOK).
- Nunca executar em producao: `npm run db:push`, `npm run db:seed`, scripts de backfill, SQL manual de `INSERT/UPDATE/DELETE/DDL`.
- Antes de deploy: validar destino do banco (`DATABASE_URL`/`REPLIT_DB_URL`).

## Regras de multiusuario e acesso (v2.0.0)
- Todo dado financeiro e escopado por workspace; nenhuma funcao de leitura ou escrita financeira sem `workspaceId`.
- Rotas financeiras pegam o workspace so por `workspaceDaRequisicao(req)` (`server/workspace.ts`, middleware `resolverWorkspace`) e passam como primeiro argumento a `storage`. Respostas financeiras passam por `paraResposta` (sem `workspaceId`).
- Permissao e verificada no backend em toda rota; esconder botao no frontend nao substitui a verificacao.
- Nao existe cadastro aberto; conta nasce so por convite da secao Acessos.
- Senha, token e hash nunca aparecem em log, resposta de API, `audit_log` ou mensagem de erro.
- Mudanca em auth, permissoes ou escopo exige teste de isolamento entre workspaces (usuario A nunca le nem altera dado de B).
