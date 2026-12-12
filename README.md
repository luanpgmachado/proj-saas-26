# Projeto Financa Familiar (SaaS)

Repositorio para um SaaS financeiro familiar desktop-first, com foco em
legibilidade, previsibilidade e controle explicito.

## Estrutura
- `AGENTS.md`: fluxo PDCA e engenharia de contexto.
- `docs/canonicos/CONTEXT.md`: o que e o produto, para quem existe e seus principios.
- `docs/canonicos/RULES.md`: regras obrigatorias para trabalho no projeto.
- `docs/canonicos/UX_BLUEPRINT.md`: blueprint UX canonico, sem codigo.
- `docs/canonicos/API_CONTRACT.md`: contrato base da API.
- `docs/canonicos/MODELO_DADOS.md`: modelo de dados e relacoes.
- `docs/USAGE.md`: passo a passo de uso local.
- `docs/USAGE_REPORTING.md`: uso seguro de PostgreSQL read-only para relatorios.
- `docs/PROMPTS/`: prompts operacionais por papel.
- `docs/canonicos/RUNBOOK.md`: ordem de trabalho e fluxo operacional.

## Leitura inicial para agentes
0. `AGENTS.md`
1. `docs/canonicos/CONTEXT.md`
2. `docs/canonicos/RULES.md`
3. Prompt correspondente em `docs/PROMPTS/`

## Canonicos
Os arquivos em `docs/` sao a base de referencia do projeto. O README apenas
aponta a estrutura e o fluxo de leitura.

## Instalar no iPhone (PWA)
O app pode ficar na tela de início do iPhone, abrindo em tela cheia como um app.

1. Abra o endereço do app no **Safari** (precisa ser o Safari).
2. Toque em **Compartilhar** (quadrado com a seta para cima).
3. Role e toque em **Adicionar à Tela de Início**.
4. Confirme o nome "Finanças" e toque em **Adicionar**.
5. Abra pelo ícone novo na tela de início e faça login.

O app instalado guarda o próprio login, separado do Safari. Ele precisa de internet:
dados financeiros nunca ficam guardados no aparelho pelo service worker.
Ícones: gerados por `python3 scripts/pwa/gerar-icones.py` (desenho em `scripts/pwa/icone.svg`).

