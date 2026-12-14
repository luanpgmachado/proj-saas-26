# Context

## Produto
SaaS controle financeiro familiar, desktop-first com suporte a mobile (decisao 2026-12-12), operado como planilha mensal viva. Uso diario, foco leitura clara de numeros.

Multiusuario por workspace (decisao 2026-12-12, release v2.0.0):
- Workspace = um "lar". Dados financeiros pertencem ao workspace; usuarios entram nele por vinculo.
- Quem esta no mesmo workspace ve os mesmos dados (ex: casal). Outra familia tem workspace proprio e nao ve nada do primeiro.
- Dados atuais continuam compartilhados: viram o workspace "Familia", com os usuarios atuais como membros.
- O que cada usuario pode fazer vem de grupos de acesso e permissoes (ex: Administrador, Membro, Leitor). Regras financeiras automaticas (ex: categorizacao) ficam fora.
- Cadastro fechado: nao existe cadastro aberto. Toda conta nasce pela secao Acessos, gerida so por admin, via convite por e-mail.
- Usuario pode excluir a propria conta. Admin pode bloquear e desbloquear acesso.

## Formas de uso
- Web no navegador (desktop e mobile).
- iPhone: PWA instalado na tela inicial (Safari, "Adicionar a Tela de Inicio"), com login persistente por token. E a forma oficial de uso no celular enquanto nao houver comercializacao nem conta Apple Developer.
- App nativo iOS (Expo): adiado ate existir conta Apple Developer paga. Plano guardado na issue `DEV-446`.

## Para quem
Familias e usuarios que registram entradas/saidas manualmente, precisam controle explicito sobre mes e ano.

## Principios
- Previsibilidade total de tela e comportamento.
- Legibilidade acima de estetica.
- Controle explicito, sem automacao implicita.
- Dados numericos claros e comparaveis.
- Interface direta, sem elementos decorativos. Excecao: o mascote Stacky aparece so em estados vazios, login, 404 e confirmacoes (nunca em telas de numeros, nem como gamificacao).
- Isolamento de dados entre workspaces acima de conveniencia: na duvida, negar acesso.

## Nao e
- Nao mobile-first: desktop e a referencia, mas todas as telas precisam funcionar em 390px (sem overflow horizontal, sidebar em gaveta).
- Nao gamificado ou motivacional.
- Nao ferramenta recomendacao financeira.
- Nao sistema com interacoes animadas ou modais frequentes. Motion permitido: apenas transicoes curtas de cor/opacidade; sem deslocamento ou elevacao em hover; `prefers-reduced-motion` respeitado.
- Nao painel analitico com graficos complexos.
- Nao tem cadastro aberto nem auto-servico de criacao de workspace.
- Nao app nativo de loja (por enquanto).
