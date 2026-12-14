# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users
Famílias e pessoas leigas em finanças que registram entradas e saídas manualmente e precisam de controle explícito sobre o mês e o ano. Uso diário, em desktop (referência) e celular (390px). Tarefa: lançar o que entrou e saiu, ver o que já foi pago e o que falta pagar, sem precisar entender termos financeiros.

## Product Purpose
SaaS de controle financeiro familiar operado como uma planilha mensal viva: Visão do Mês, Lançamentos, Recorrências, Panorama Anual, Metas, Investimentos/Reserva, Categorias, Métodos de Pagamento e Usuários (admin). Sucesso: a pessoa entende em segundos quanto entrou, quanto saiu, quanto já pagou e quanto falta, e mantém o hábito de registrar.

## Positioning
Controle manual e explícito, sem automação implícita e sem recomendação financeira, escrito para quem não é do assunto. Marca de produto: Meu Controle (meucontrole.cloud), com a identidade visual e de voz da LifeStack.

## Operating Context
Registro manual de lançamentos, competência mensal global (YYYY-MM) escolhida na sidebar, tabelas e cartões de métricas lidos com frequência. Repositório `luanpgmachado/proj-saas-26`; frontend React 18 + Vite + Tailwind + Wouter em `client/`, backend Express/PostgreSQL. Fluxo PDCA e docs canônicos em `docs/canonicos/` (CONTEXT, UX_BLUEPRINT, RULES).

## Capabilities and Constraints
- Desktop-first, todas as telas funcionam em 390px (sem overflow horizontal; sidebar vira gaveta abaixo de 768px).
- Movimento restrito a transições curtas de cor/opacidade; `prefers-reduced-motion` respeitado (docs canônicos).
- Datas ao usuário em `dd/mm/aaaa`; números com `tabular-nums`; fontes servidas pelo próprio app (sem Google Fonts).
- Não é gamificado, não é ferramenta de recomendação financeira, não é painel analítico com gráficos complexos.
- Vocabulário atual (Competência, Recorrências, Falta Pagar) é candidato a simplificação; contrato técnico (API/schema) mantém naming existente.
- Decisão em aberto: `docs/canonicos/UX_BLUEPRINT.md` (Inter, azul `221 83% 53%`, "sem elementos decorativos") conflita com o brand LifeStack e precisa ser atualizado depois que a direção visual for aprovada.

## Brand Commitments
- Marca na interface: **Meu Controle**, com identidade LifeStack (decisão do usuário: brand completo, com personalidade, incluindo o mascote Stacky).
- Cores: verde `#0E4D45` dominante, `#147066`, `#3DB8A6`; âmbar `#D98E12` só como acento; neutros `#FAF8F3`, `#17201D`, `#E3EFE9`, `#101714`.
- Fontes: Plus Jakarta Sans (títulos) e Public Sans (texto).
- Voz: simples e acolhedora, linguagem do dia a dia, sem jargão e sem culpar.

## Evidence on Hand
Capturas de tela e snapshots em `artifacts/playwright/`; auditoria de frontend em `docs/auditoria/AUDITORIA_FRONTEND_2026-12-11.md`. Sem depoimentos, métricas de uso ou dados de mercado: não inventar.

## Product Principles
- Previsibilidade: a mesma estrutura de tela e comportamento em todo o app.
- Leitura de números primeiro: valores claros, alinhados e comparáveis.
- Controle explícito: nada acontece sem o usuário pedir.
- Linguagem que o leigo entende sem consultar ajuda.
- Acolher sem gamificar: personalidade a serviço da clareza, não do enfeite.

## Accessibility & Inclusion
Contraste AA (texto ≥ 4,5:1), anel de foco em `:focus-visible`, link "Pular para o conteúdo", modais acessíveis (`role="dialog"`, Esc fecha, foco preso e devolvido), ações visíveis em toque e por teclado, pt-BR.
