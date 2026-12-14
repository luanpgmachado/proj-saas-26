# UX Blueprint

## Diretrizes gerais
- Desktop-first, com suporte a mobile (390px) em todas as telas (decisao 2026-12-12).
- Abaixo de 768px: sidebar vira gaveta (botao de menu no topo, fecha com Esc e ao navegar); tabelas rolam horizontalmente dentro do proprio cartao ou viram lista; sem overflow horizontal na pagina.
- Abaixo de 768px (DEV-448): Lançamentos, Recorrências e Panorama Anual viram lista em cartões (sem tabela larga); a barra do topo mostra o seletor compacto de competência em Dashboard, Lançamentos e Recorrências; campos de formulário usam fonte de 16px (o iOS amplia a página ao focar campo menor, e no app instalado a tela fica ampliada); modais cabem dentro da área segura.
- Grid fixo.
- Hierarquia visual orientada a leitura de numeros.
- Sem animacoes e sem modais, exceto se explicitado. Motion permitido: transicao curta de cor/opacidade; sem translate/elevacao em hover; `prefers-reduced-motion` desliga transicoes.
- Modais usam um unico componente acessivel (`role="dialog"`, `aria-modal`, Esc fecha, foco preso e devolvido).

## Diretrizes visuais (Layout 3.1 — brand LifeStack, decisao 2026-12-14)
- Identidade: brand board LifeStack v1.0. Substitui o azul de marca decidido em 2026-12-12 (pedido do Luan: tirar a "cara de IA" do front-end).
- Paleta (tokens em `client/src/index.css`):
  - Marca/acao: verde profundo `#0E4D45` (`--brand`, `--primary`); hover e numeros positivos `#147066` (`--brand-2`, `--success`).
  - Verde luminoso `#3DB8A6` (`--brand-luminoso`): so em fundo escuro ou como marca grafica (contraste 2,4:1 no branco).
  - Ambar `#D98E12` (`--destaque`): so acento (marcador, porta do logo). Nunca texto em fundo claro; texto de aviso usa ambar escurecido `#8A5A0B` (`--warning`).
  - Fundo papel `#FAF8F3`, texto `#17201D`, verde claro `#E3EFE9` (`--accent`), linhas `#E6E2D8` (`--border`).
  - Saida/erro: vermelho `#B42318` (`--destructive`).
- Tipografia: `Plus Jakarta Sans` em titulos e valores dos cartoes (`font-display`); `Public Sans` no texto (`font-sans`). Ambas servidas pelo proprio app (self-host, `@fontsource-variable`), sem Google Fonts.
- Numeros: `tabular-nums` (alinhamento consistente em tabelas e cards).
- Cartoes e secoes: "surface cards" brancos sobre o fundo papel, radius ~10px, borda de 1px `--border`, sem sombra. Sombra so em elemento que flutua (modal).
- Menu lateral em verde profundo; item ativo com fundo `#147066` e regua `#3DB8A6` a esquerda.
- Rotulos em caixa normal (sem caixa alta com espacamento largo); cabecalho de tabela com fundo `--muted`.
- Cartoes de metrica sem icone: marcador quadrado na cor do tipo (entrada, saida, pago, pendente) ao lado do rotulo.
- Interacoes: apenas `hover`/`focus` discretos; transicao so de cor/opacidade. Anel de foco so em `:focus-visible`.
- Paleta semantica com contraste AA (texto >= 4,5:1); nao usar vermelho/verde em graficos categoricos (`client/src/lib/cores.ts`).
- Datas ao usuario: `dd/mm/aaaa` (helper unico `formatarData`); `dd/mm` apenas em listas compactas do Dashboard. Nunca ISO.
- PWA: `theme_color` e icones em `#0E4D45` com a porta em ambar (`scripts/pwa/gerar-icones.py`).

## Layout 3.2 — linguagem simples e estados (plano da critica Impeccable, 2026-12-14)
Publico: pessoa leiga em financas. Nome do produto: **Meu Controle** (header, `<title>`, manifest do PWA, login). API e schema seguem com nomes tecnicos; so a UX muda de vocabulario.
- Vocabulario (UX em PT-BR): "Dashboard" → **Visao do mes**; "Competencia" → **Mes**; "Metodo de pagamento" → **Forma de pagamento**; "Aporte" → **Guardar dinheiro**; "Gerar Mes" → **Criar lancamentos do mes**; "Atrasado" → **Venceu** (chip "Vencidos"); "Deletar" → **Excluir**; "Receita/Despesa" → **Entrada/Saida**; "Grupo" (lancamento) → **Como se repete?**.
- Visao do mes: a resposta principal e **"Falta pagar"** (bloco de destaque em verde, com barra da parte ja paga). Abaixo, tres numeros: Entrou, Saiu ou vai sair, Sobra (ou Faltam para cobrir). Categorias em **barras ordenadas por valor** (substitui o grafico de rosca). Proximas contas: "venceu ha N dias / vence em N dias", valor na cor do texto e botao **Paguei**.
- Lancamentos: tabela com 5 colunas (Data, Descricao com categoria e forma de pagamento na segunda linha, Situacao, Valor, Acoes). A situacao (Pago/Pendente/Venceu) e o proprio botao que alterna pago/pendente. Saida na cor do texto com "−", entrada em verde com "+"; vermelho so para o que exige acao (Venceu). Acoes sempre visiveis, alvo de toque >= 40px.
- Feedback: toda acao que grava mostra aviso no rodape (`AvisoContext`: sucesso 4 s, erro 8 s, `role` status/alert). Erro de carregamento mostra `ErroCarregar` com "Tentar de novo", nunca R$ 0,00 como se fosse o valor real. Erro de formulario aparece dentro do modal. Mensagens sem codigo HTTP.
- Modais de formulario nao fecham ao clicar fora (evita perder o que foi digitado); confirmacoes e avisos continuam fechando.
- Exclusao pede confirmacao dizendo o que sera excluido. Sem "desfazer" por enquanto (exigiria nova rota na API).
- Datas "de hoje" usam a data local do navegador (`hojeISO`), nunca `toISOString` (UTC).
- Estados vazios com o Stacky (`EstadoVazio`): dizem o que falta e oferecem o proximo passo. Pagina inexistente mostra "Nao encontrei essa pagina".
- Login: acesso somente por convite (sem link "Criar conta"); links "Esqueci minha senha"; link de redefinicao invalido oferece "Pedir um novo link".
- Cartao de credito: o tipo "Cartao de credito" define que e cartao (sem checkbox separado).

## Navegacao Global (Layout)
- App usa **menu lateral** (sidebar) — reduz abas no topo, agrupa funcionalidades.
- Estrutura de tela (sempre):
  - Menu lateral a esquerda (sticky) com logo/nome do produto.
  - Area de conteudo a direita.
- Comportamento de rolagem:
  - Menu lateral permanece visivel (sticky).
  - Apenas area de conteudo rola.
- Menu lateral:
  - Mostra **grupos com titulos** e itens abaixo.
  - Destaca item ativo claramente (fundo leve + borda/linha de acento).
  - Destaca **grupo ativo** (grupo que contem rota atual) de forma discreta.
  - Mantem foco visivel e suporte a teclado.
  - Pode ser **recolhivel** (toggle manual), reduzindo para icones.
    - Persistir escolha do usuario (ex: `localStorage`).
    - Sem animacao obrigatoria; transicao suave simples aceitavel.
  - Link acessibilidade "Pular para o conteudo" obrigatorio: primeiro elemento focavel da pagina (antes da sidebar).
- Menu lateral inclui **seletor global de competência mensal (YYYY-MM)**:
  - Visivel na sidebar — usuario sempre sabe mês ativo. No celular (gaveta), aparece tambem na barra do topo das telas que ele controla.
  - Controla: **Visão do Mês (Dashboard)**, **Lançamentos**, **Recorrências**.
  - **Nao** controla **Panorama Anual** — independente, usa filtro proprio de ano.

## Topo de Pagina (Padrao)
- Toda tela inicia com `.barra-topo` (previsibilidade).
- Estrutura do `.barra-topo`:
  - Esquerda: titulo da tela (h2) e, quando aplicavel, controles de contexto (ex: seletor de mês/ano).
  - Direita: acao principal da tela (ex: `+ Novo Lançamento`, `+ Nova Recorrência`), quando existir.
- Bloco de filtros (se existir) vem abaixo do `.barra-topo` (sem grudar no header global).
- Layout 3.0: implementar como `CabecalhoConteudo` com:
  - `titulo` + `subtitulo` (opcional)
  - `acoes` (direita)
  - seletor de mês/ano quando aplicavel

### Mapa de navegacao (grupos)
- **Principal**
  - Dashboard (`/`) — tela de Visão do Mês
  - Lançamentos (`/transactions`)
  - Recorrências (`/recurrences`)
  - Panorama Anual (`/annual`)
  - Metas (`/goals`)
  - Investimentos / Reserva (`/investments`)
- **Configurações**
  - Categorias (`/categories`)
  - Métodos de Pagamento (`/payment-methods`)
- **Acessos** (v2.0.0) — grupo visivel so para quem tem `access.manage`; substitui o antigo item Usuários
  - Usuários (`/acessos/usuarios`)
  - Grupos e permissões (`/acessos/grupos`)
  - Auditoria (`/acessos/auditoria`)
  - `/admin/users` redireciona para `/acessos/usuarios`.
- **Rodape da sidebar**
  - Minha conta (`/conta`) — todo usuario
  - Sair

## Comportamento por permissao (v2.0.0)
- Frontend usa `permissions` de `/api/auth/me` (ou do login) para decidir o que mostrar; backend continua sendo a barreira real.
- Item de menu aparece so com a permissao `.read` do recurso da tela; Dashboard e Panorama Anual exigem `transactions.read`.
  - Investimentos / Reserva abre com `reserve.read` ou `investments.read`; cada bloco da tela so aparece com a permissao dele.
  - Mapa rota -> permissao em `client/src/lib/permissoes-ui.ts` (`PERMISSOES_DA_ROTA`).
- Sem `.write` do recurso: botoes de criar ("+ Novo ..."), editar, excluir, pausar, marcar pago e "Gerar Mês" nao aparecem; dados seguem visiveis.
- Rota aberta sem permissao (link direto): estado vazio com texto "Você não tem acesso a esta tela." e link para o Dashboard; sem redirecionamento silencioso.
- `403` em acao: mensagem inline "Você não tem permissão para esta ação." (`role="alert"`), sem modal.
- `403` de usuario bloqueado ou `401` sem sessao/token valido: volta ao login com a mensagem da API.
- Nome do workspace aparece na sidebar, abaixo do nome do produto, como texto discreto.


- Topo com titulo/subtitulo a esquerda e acao principal a direita (Layout 3.0).
- Competencia mensal controlada pelo seletor global da sidebar.
- Quatro cards horizontais: Entradas, Saidas, Ja Pago, Falta Pagar.
  - `Ja Pago` = soma de lancamentos `exit` pagos no mes (`paidExitsCents`).
  - `Falta Pagar` = `exitsCents - paidExitsCents`.
- Blocos abaixo (duas colunas no desktop):
  - "Distribuição por Categoria" como grafico simples tipo donut + legenda.
  - "Próximos Vencimentos" como lista dos proximos lançamentos `exit` nao pagos no mês (top 5).
- Sem card de "insight" generico no fim (removido em 2026-12-14: frase fixa, sem dado do mes). Subtitulo do topo mostra o mes por extenso (ex.: "Dezembro de 2026").
- Clicar "+ Novo Lançamento" abre modal de cadastro (explicitado).
  - Campos: descricao, valor (R$), data, categoria, método de pagamento, tipo e grupo (fixed/installment/entry).
  - Regra `type=entry => group=entry` aplicada no modal.

## Tela de Lançamentos
- Topo com titulo/subtitulo e botao "+ Novo Lançamento".
- Lista reflete competencia mensal ativa no seletor global da sidebar.
- Barra de filtros:
  - Chips: Todos, Pagos, Pendentes, Atrasados (visual; mapeamento interno pode usar `type`/`isPaid` quando aplicavel).
  - Busca por descricao (cliente).
- Barra de resumo rapido (abaixo chips, acima filtros avancados):
  - `Total Geral` (liquido da lista filtrada visivel) = somatorio de entradas menos somatorio de saidas.
  - `Total Pago` = somatorio de lancamentos `exit` com `isPaid = true` na lista filtrada visivel.
- Tabela principal em surface card:
  - Colunas: data, descricao, tipo, categoria, metodo, status (selo textual Pago/Pendente/Atrasado), valor, acoes. Ordenada por data. Saida paga nao usa riscado.
  - Acoes por linha com `aria-label`; visiveis em toque (sem depender de hover) e acessiveis por teclado.
- Gerenciamento de categorias nao ocorre aqui — exibir link/botao "Gerenciar categorias" → `/categories`.

## Tela de Categorias
- Grid de cards (desktop-first), cada card mostra:
  - Nome da categoria
  - Tipo (Receita/Despesa)
  - Contagem de lançamentos no mês atual (opcional, calculado no cliente).
- Acoes por card discretas: editar, excluir.
- Botao "+ Nova Categoria" abre modal de criacao (explicitado).
  - Campos: Nome, Tipo (income/expense), Orcamento mensal (R$, opcional).
  - Ao salvar: recarregar lista.
- Exclusao com confirmacao (sem modal de sistema); modal leve aceitavel (explicitado).

## Tela de Métodos de Pagamento
- Cartoes como cards (sem "limite/usado" se dado ausente no backend).
- "Contas e Outros" como lista em surface card.
- Acoes discretas: editar/excluir (sem chamar atencao).
- "Pago no mês" visivel e funcional.
- Campos de fechamento e vencimento apenas para cartoes.
- Criar/editar metodo usa modal existente (explicitado).

## Tela de Panorama Anual
- Tabela anual como elemento principal (12 linhas).
- Valores alinhados a direita.
- Grafico simples abaixo da tabela ("Evolucao do ano") — reforco visual, sem interacao e sem animacao:
  - Barras de Entradas (solidas, `--success`) e Saidas (hachuradas com contorno, `--destructive`) por mes; Saldo como linha (`--foreground`) com ponto por mes (positivo `--success`, negativo `--destructive`, zero vazado neutro). Linha do zero marcada no eixo.
  - Cor nunca e o unico sinal: hachura, forma (barra × linha) e legenda em texto.
  - `role="img"` com `aria-label` resumindo o ano (melhor e pior mes, meses com saldo negativo); os valores exatos ficam na tabela.
  - Mobile (< 480px): SVG na largura do card, rotulos do eixo Y sem `R$`; sem overflow horizontal.
  - Ano sem lancamentos: texto "Sem lancamentos em AAAA" no lugar do grafico.

## Tela de Metas Financeiras
- Lista vertical de metas.
- Cada meta em bloco simples.
- Barra de progresso discreta e percentual numerico.
- Botao de aporte dentro do bloco.
- Historico de aportes em tabela logo abaixo.

## Tela de Investimentos / Reserva
- Dois blocos verticais bem separados.
- Reserva de emergencia no topo, investimentos abaixo.
- Apenas lista de aportes, sem simulacoes/projecoes.

## Tela de Recorrências
- Topo com botoes "Gerar Mês" e "+ Nova Recorrência" a direita.
- Competencia mensal controlada pelo seletor global da sidebar.
- Clicar "Gerar Mês": usa competencia mensal ativa, chama endpoint de geracao, exibe mensagem com qtd de transacoes criadas.
- Abaixo, tabela com todas recorrencias cadastradas.
- Colunas (implementadas): descricao, categoria, metodo, dia, status, valor, acoes. Tipo, grupo, inicio e fim ficam no formulario (decisao 2026-12-12: tabela enxuta em vez das 11 colunas originais).
- Acoes por linha discretas: editar, pausar, deletar, reativar (conforme status atual).
  - Clicar deletar: pedir confirmacao — transacoes vinculadas nao pagas serao removidas.
- "Editar" abre formulario inline no topo da tabela com dados preenchidos.
- "+ Nova Recorrência" abre formulario inline no topo da tabela (sem modal).
- Formulario de nova recorrencia/edicao:
  - Campos: descricao, tipo (entry/exit), grupo (fixed/installment/entry), valor (R$), categoria, método de pagamento, data inicio, data fim, dia do mês (1-31), total de parcelas (obrigatorio se grupo=installment).
  - Se tipo "entry", grupo fixo = "entry".
  - Se tipo "exit", grupo = "fixed" ou "installment".
  - Status inicial: active.
  - Ao salvar, backend dispara geracao automatica de transacoes conforme regras de recorrencia.
- Validacoes:
  - group permitido: fixed | installment | entry.
  - status permitido: active | paused.
  - type=entry => group=entry.
  - type=exit => group != entry.
  - group=installment => endDate e installmentTotal obrigatorios.
  - dayOfMonth entre 1 e 31.

## Login e convite (v2.0.0)
- Login: sem link de cadastro. Texto discreto: "Acesso somente por convite."
- Usuario bloqueado: mensagem "Acesso bloqueado. Fale com o administrador." (`role="alert"`).
- Tela de convite (`/criar-conta`, rota existente aberta pelo link do e-mail): mostra e-mail e nome do workspace de destino; campos nome e senha.

## Secao Acessos (somente `access.manage`, v2.0.0)
- Topo padrao (`CabecalhoConteudo`) com titulo "Acessos" e abas/links: Usuários, Grupos e permissões, Auditoria.
- Usa os componentes base (`Botao`, `Campo`, `Select`, `Tabela`, `Selo`, `Modal`); funciona em 390px (tabela vira lista).
- Usuários:
  - Acao principal: "+ Convidar usuário" abre modal (explicitado) com e-mail e grupo. Admin da plataforma ve tambem a opcao "Novo workspace" com campo nome do workspace.
  - Tabela: nome, e-mail, grupo(s), status (selo textual Ativo/Bloqueado), ultimo acesso (`dd/mm/aaaa`), acoes.
  - Convites pendentes listados abaixo da tabela (e-mail, grupo, expira em).
  - Acoes por linha (com `aria-label`, visiveis em toque): editar (modal com nome, e-mail, grupos, posse do workspace), bloquear/desbloquear, enviar redefinicao de senha, excluir.
  - Bloquear e excluir pedem confirmacao em modal com o efeito escrito ("O usuário perde o acesso na hora, em todos os dispositivos.").
  - Acoes proibidas pelas protecoes (proprio usuario, ultimo administrador) aparecem desabilitadas com o motivo em texto.
  - Admin nunca digita nem ve senha.
- Grupos e permissões:
  - Lista de grupos com nome, quantidade de membros e selo "Padrão" nos grupos iniciais.
  - "+ Novo grupo" e editar abrem formulario inline no topo da lista (sem modal): nome + permissoes em checkboxes agrupadas por recurso (Ler / Editar), mais "Gerenciar acessos".
  - Marcar "Editar" marca "Ler" do mesmo recurso.
  - Grupos padrao: nome fixo; Administrador nao permite desmarcar permissoes.
  - Excluir so aparece para grupo sem membros e nao padrao.
- Auditoria:
  - Tabela somente leitura, mais recentes primeiro: data e hora (`dd/mm/aaaa hh:mm`), quem, acao (texto em PT-BR), alvo.
  - Botao "Carregar mais" no fim (sem rolagem infinita).

## Minha conta (`/conta`, todo usuario, v2.0.0)
- Mostra nome, e-mail, workspace e grupo(s) (somente leitura).
- Botao "Sair".
- "Excluir minha conta" em bloco separado no fim: abre modal (explicitado) que explica o efeito ("Seus acessos são removidos. Os dados do workspace continuam para os demais membros."), pede a senha e confirma.
- Se a API recusar por ser o ultimo dono/administrador, mostrar o motivo e orientar a transferir antes.

## PWA no iPhone (v2.0.0)
- Instalavel pela tela inicial: manifest com nome "Meu Controle", icones, `display: standalone`, cor de tema = `--brand`.
- Respeita area segura (notch e barra inferior) com `env(safe-area-inset-*)`.
- Service worker minimo, do proprio dominio: guarda so arquivos estaticos (`/assets`, icones) e a casca da pagina para abrir sem internet; nunca guarda `/api` nem dados financeiros.
- Login persistente: o app renova o acesso sem pedir login de novo enquanto o refresh token for valido; ao expirar, volta ao login.
- Sem tela de "instale o app" insistente; no maximo uma dica discreta no login em Safari iOS fora do modo standalone.
