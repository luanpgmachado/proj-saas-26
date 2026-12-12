# Context

## Produto
SaaS controle financeiro familiar, desktop-first com suporte a mobile (decisao 2026-12-12), operado como planilha mensal viva. Uso diario, foco leitura clara de numeros.

## Para quem
Familias e usuarios que registram entradas/saidas manualmente, precisam controle explicito sobre mes e ano.

## Principios
- Previsibilidade total de tela e comportamento.
- Legibilidade acima de estetica.
- Controle explicito, sem automacao implicita.
- Dados numericos claros e comparaveis.
- Interface direta, sem elementos decorativos.

## Nao e
- Nao mobile-first: desktop e a referencia, mas todas as telas precisam funcionar em 390px (sem overflow horizontal, sidebar em gaveta).
- Nao gamificado ou motivacional.
- Nao ferramenta recomendacao financeira.
- Nao sistema com interacoes animadas ou modais frequentes. Motion permitido: apenas transicoes curtas de cor/opacidade; sem deslocamento ou elevacao em hover; `prefers-reduced-motion` respeitado.
- Nao painel analitico com graficos complexos.