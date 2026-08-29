---
title: "HexaMap Studio V9 — Auditoria UI/UX adversarial"
date: 2026-08-29
status: concluida
candidate_commit: 1b6e3281cc8d8cc55971c81501bda25c993a672d
auditor: Codex
tags:
  - hexmap
  - ui
  - ux
  - qa-visual
---

# HexaMap Studio V9 — Auditoria UI/UX adversarial

> [!FAIL] Veredito
> **REJECT para apresentação como produto maduro.** A fundação funcional é forte e os testes automatizados passam, mas a experiência visível é uma demonstração técnica comprimida, não uma ferramenta editorial confortável. O principal defeito é estrutural: o produto tenta mostrar o mapa inteiro o tempo todo e sacrifica leitura, foco, navegação e ergonomia para fazê-lo caber.

## Candidato e método

- baseline isolado: `1b6e3281cc8d8cc55971c81501bda25c993a672d`;
- aplicação auditada: `http://127.0.0.1:8123/preview-inline.html` e entrypoint modular `/`;
- viewports: 1440×900, 1024×768 e 390×844;
- estados: mapa livre, drawer de hexágono, layout por eixos, ajuda, tablet e mobile;
- gates executados: `npm test`, `npm run validate`, browser smoke e console do navegador;
- console: sem warnings ou errors nos estados observados;
- limites: drag topológico, import/export, falha de assets, perda de contexto WebGL e reduced-motion não possuem evidência visual completa nesta rodada.

## Matriz de evidências

| Estado | Desktop | Tablet | Mobile | Interação | Evidência |
|---|---:|---:|---:|---:|---|
| Mapa livre | capturado | capturado | capturado | fit/zoom | `01`, `04`, `06` |
| Drawer de hexágono | capturado | desconhecido | capturado | seleção/edição | `02`, `05` |
| Eixos X/Y | capturado | desconhecido | desconhecido | troca de layout | `03` |
| Ajuda | capturado | desconhecido | desconhecido | abrir/fechar | `07` |
| Entrypoint modular | capturado | desconhecido | desconhecido | cold load | `08` |
| Console | limpo | não isolado | não isolado | runtime | leitura do browser |
| Teclado | inspeção parcial | desconhecido | n/a | atalhos/tab order | DOM/código |
| Touch | não comprovado | não comprovado | falha provável | pan/drag | handlers de mouse + frame mobile |
| Reduced motion | ausente | ausente | ausente | preferência do SO | CSS sem media query |

## Blockers críticos

### P0 — Mobile não entrega o mapa

**Estado:** 390×844, mapa livre.  
**Falha observada:** territórios das bordas ficam cortados; muitos hexágonos têm bounding boxes parcial ou totalmente fora do viewport; o fit cai para 36%, tornando texto ilegível. A composição mantém a lógica espacial de desktop em vez de criar navegação mobile.  
**Critério violado:** composição mobile autorada, alcance por toque, legibilidade, recuperação.  
**Evidência:** `04-mobile-default-390x844.png`, `05-mobile-hex-drawer-390x844.png`.  
**Causa provável:** mundo fixo de 2200×1400, fit global e responsividade restrita a esconder controles.  
**Menor reparo coerente:** definir estratégia mobile própria: viewport navegável com minimapa/índice de clusters, zoom mínimo legível e ação explícita “ver mapa inteiro”; não tentar exibir todos os clusters simultaneamente.  
**Recheck:** cada cluster selecionável por toque sem coordenadas negativas; corpo mínimo de 14–16 px; targets ≥44 px; pan/zoom recuperável.

### P0 — Informação primária abaixo do limiar de leitura

**Estado:** desktop 1440×900 (52%), tablet 1024×768 (43%), mobile (36%).  
**Falha observada:** títulos dos hexágonos, contagens e rótulos de relações viram microtexto. O mapa “cabe”, mas deixa de ser lido.  
**Critério violado:** o mapa deve dominar o viewport e labels devem ser editoriais e legíveis no fit-to-view.  
**Evidência:** `01`, `04`, `06`, `08`.  
**Causa provável:** `fitMap()` privilegia bounds globais e margens uniformes, sem piso de escala baseado na tipografia.  
**Menor reparo coerente:** abandonar fit total como default; iniciar em um cluster/foco narrativo e oferecer overview separado. Usar LOD: títulos resumidos no overview, conteúdo completo no zoom de trabalho.  
**Recheck:** leitura sem zoom manual em cada viewport; relação e direção distinguíveis a 100% de captura.

### P0 — Interação móvel/touch não está demonstrada e a implementação é mouse-first

**Estado:** mobile e inspeção do código de interação.  
**Falha observada:** pan/drag é ligado a `mousemove`/`mouseup`; a UI comunica “arraste”, mas não fornece affordance ou alternativa touch comprovada.  
**Critério violado:** touch, drag, recuperação, paridade funcional.  
**Evidência:** handlers em `app.js` e frame `04`.  
**Causa provável:** modelo de interação construído para ponteiro de desktop.  
**Menor reparo coerente:** migrar para Pointer Events com captura de ponteiro, limiar de drag, prevenção seletiva de scroll, testes de toque e ação alternativa via menus.  
**Recheck:** drag de hex/cluster, pan e seleção em emulação touch real, sem scroll lock acidental.

## Problemas graves de UI/UX

### P1 — Ausência de hierarquia narrativa inicial

Todos os seis clusters recebem peso semelhante. Não há entrada, pergunta orientadora, legenda semântica, sequência ou recomendação do que observar primeiro. O resultado parece inventário, não instrumento de sensemaking.

### P1 — Espaço morto coexistindo com conteúdo microscópico

Desktop e tablet reservam grandes áreas vazias abaixo e entre territórios, enquanto o sistema reduz o mapa. É um sinal de algoritmo de enquadramento, não de composição autorada.

### P1 — Relações quase desaparecem

Setas e labels são pequenas, de baixo contraste e visualmente secundárias a ponto de a causalidade se perder. A forma hexagonal domina, mas o sentido do sistema — as relações — não.

### P1 — A forma hexagonal não comunica uma semântica suficiente

Adjacência expressa cluster, mas cada célula poderia ser circular sem perda substancial na leitura atual. Não há legenda explicando por que hexágonos, o que contato significa ou como recombinação altera interpretação.

### P1 — Chrome compete com o conteúdo

A topbar tem marca, quatro ferramentas, seletor, settings e sete ações icônicas. No desktop é o elemento de maior contraste e nitidez; o mapa parece plano de fundo. O produto inverte a prioridade que seus próprios gates exigem.

### P1 — Iconografia críptica e dependente de tooltip

`⌗`, `⇧`, `⇩`, `↺`, `⚙` e setas de undo/redo não formam vocabulário autoevidente. Em tablet/mobile vários controles perdem contexto ou somem. Importar/exportar usam setas cujo sentido pode ser confundido com upload/download.

### P1 — Responsividade por ocultação e quebra, não por recomposição

Em 1024 px a identidade vira apenas um quadrado, a topbar salta para 113 px e deixa uma segunda linha quase vazia. Em 390 px o seletor de layout e ações desaparecem, outras ações continuam fora da tela. Não há navegação alternativa para funções escondidas.

### P1 — Drawer destrói contexto espacial

Em desktop, o drawer cobre parte do mapa e do cluster que acabou de ser selecionado. O usuário perde a relação entre objeto e edição. O mapa não faz reframe consciente do painel.

### P1 — Split editor inadequado no drawer estreito

No frame `02`, editor e preview lado a lado em 410 px produzem colunas estreitas, quebras agressivas e baixa escaneabilidade. “Dividir” é oferecido mesmo sem largura útil.

### P1 — Tooltip/toast bloqueia conteúdo e campos no mobile

Após selecionar “Autonomia”, o overlay escuro cobre resumo, controles e início do conteúdo. É informação redundante posicionada sobre a tarefa principal, sem zona segura responsiva.

### P1 — Layout de eixos perde dados atrás do drawer

Ao trocar para Eixos X/Y, settings abre automaticamente ocupando 410 px; células e clusters à direita ficam cortados atrás do painel. O reframe não preserva a área útil nem sinaliza conteúdo encoberto.

### P1 — Eixos não oferecem leitura analítica suficiente

Os hexágonos aparecem como colunas discretas, mas não há explicação visual de escala, distribuição, sobreposição ou razão do empilhamento. Relações ficam quase invisíveis. O modo parece scatterplot decorativo, não ferramenta analítica.

### P1 — Navegação por teclado tem ordem ruim e cobertura incompleta

O `<main>` aparece antes do `<header>` no DOM: os 48 botões-hexágono entram na ordem de Tab antes dos comandos globais. Labels de cluster e relações são elementos não focáveis; operações importantes permanecem pointer-first.

### P1 — Focus styling é parcial

Há estilo customizado de foco apenas para inputs/textarea. Botões, tabs, hexágonos, relações e controles icônicos dependem do outline padrão ou não possuem estado visível consistente.

### P1 — Atalhos globais conflitam com edição e descoberta

`V`, `C` e `H` alteram ferramentas sem verificar se o foco está em input/textarea; apenas `T` possui proteção. Digitar esses caracteres em certos controles pode mudar o modo inadvertidamente. A ajuda tampouco lista todos os atalhos com clareza.

### P1 — Reduced motion não é respeitado

Há transições, hover com escala e animação de transformação, mas nenhuma regra `prefers-reduced-motion`. O fallback de movimento solicitado pelo gate não existe.

### P1 — Linguagem de interface inconsistente

Português convive com termos como “CLUSTER”, “handle”, “Scroll”, “AUTO/ASSISTIDO/MANUAL” e “honeycomb”. Isso denuncia linguagem interna de protótipo e aumenta carga cognitiva.

### P1 — Undo/redo/reset não comunicam escopo ou risco

Ícones não indicam o que será desfeito; reset é próximo de import/export e não explicita o efeito até ser acionado. A persistência local parece tranquilizadora, mas não há histórico legível, nome de arquivo ou estado sujo claro.

### P1 — Estado salvo é uma alegação rasa

“salvo localmente” ocupa status permanente, mas não mostra quando, em qual mapa, onde os dados vivem, limite, política de recuperação ou se o navegador bloqueou storage. É confiança visual sem detalhes operacionais.

## Problemas moderados e sinais de mediocridade

### P2 — Estética “bege editorial” genérica

Papel, Georgia, granulação, blur e cards translúcidos criam aparência agradável, mas intercambiável com dezenas de ferramentas de conhecimento. A identidade não emerge do significado dos mapas.

### P2 — Paleta de clusters é demasiado dessaturada

As seis cores são próximas em luminosidade e saturação. Em zoom reduzido, contornos se confundem e o mapa perde segmentação rápida; a dependência de cor também não é apoiada por padrões ou símbolos.

### P2 — Contraste muito baixo em metadados

Eyebrows, contagens, relações, ticks e status usam fontes minúsculas e cinza claro. Mesmo quando tecnicamente presentes, parecem ruído ou desaparecem.

### P2 — Densidade tipográfica incoerente

Georgia grande em drawers, sans minúscula em chrome, monospace no editor e microcaps em labels formam quatro vozes sem uma escala tipográfica coerente. A interface alterna “editorial”, “ferramenta” e “terminal” sem decisão forte.

### P2 — Labels de cluster parecem soltos

Títulos ficam longe dos territórios em alguns estados; a pequena linha colorida não cria vínculo suficiente. Em mobile, títulos podem aparecer sem o território correspondente ou fora de contexto.

### P2 — Centro visual acidental

O espaço entre Governança/Informação e as relações ao redor cria um centro vazio, enquanto nenhum elemento semanticamente central ocupa esse foco.

### P2 — Ajuda é manual de gestos, não onboarding

O popover diz como arrastar, mas não explica o modelo mental: por que formar/splitar clusters, o que significa uma seta, quando usar eixos, o que será persistido. Ele ensina mecânica sem ensinar valor.

### P2 — Ajuda cobre conteúdo e não é contextual

O painel abre sobre Tecnologia e parte do mapa, sem apontar para controles ou adaptar o conteúdo ao modo atual.

### P2 — Microcopy excessivamente técnica

“ajusta curva manualmente”, “incorporada ao JSON”, “valores X/Y persistidos” e “roteamento” expõem implementação. O usuário precisa traduzir isso para intenção de trabalho.

### P2 — Ausência de estado de primeira utilização

O demo chega preenchido e complexo. Não há percurso “crie seu primeiro hexágono → forme um cluster → conecte uma relação”, template picker ou exemplo progressivo.

### P2 — Ausência de busca, filtro e navegação por conteúdo

Com 48 itens já há necessidade de localizar entidades, pular a um cluster, filtrar tags/campos e retornar ao foco. O canvas depende de memória espacial e zoom manual.

### P2 — Falta de minimapa/breadcrumb/retorno ao foco

Após pan/zoom, o único reparo é fit global. Não há “voltar à seleção”, histórico espacial, breadcrumbs ou orientação de onde se está.

### P2 — Hover cria affordance que não existe em touch

Elevação/escala e tooltips carregam explicações importantes, mas desaparecem no touch. O produto não oferece equivalente persistente.

### P2 — Alvos de toque abaixo do recomendado

Hexágonos chegam a cerca de 44 px no mobile somente porque toda a cena foi reduzida; labels e relações são menores, tabs do drawer têm 34 px e botões de fechar/expandir 32 px.

### P2 — Statusbar mobile vira um bloco de palavras quebradas

Contadores são empilhados por wrapping acidental, não por design. O bloco ocupa grande área inferior e ainda exige decodificação.

### P2 — Drawer mobile não é modal de verdade

O mapa permanece visível nas bordas, não há scrim claro, foco não é explicitamente preso e o usuário pode perder noção do nível de navegação. A longa página mistura formulário, editor e leitura.

### P2 — Preview e edição duplicam conteúdo

No drawer, a mesma informação aparece no título, resumo, textarea e preview. Isso aumenta altura e ruído, especialmente no mobile.

### P2 — Abas têm rótulos genéricos e pouca sinalização de estado

“Conteúdo”, “Campos”, “Aparência”, “Relações” não mostram contagens, mudanças pendentes ou erros. A aba ativa depende de uma diferença tonal sutil.

### P2 — Ausência de validação e feedback inline visíveis

Não há indicação óbvia de campos obrigatórios, limites, conflitos de posição, rotas inválidas ou integridade antes de exportar.

### P2 — Controles de relação carecem de manipulação direta legível

Rotas são importantes, mas handles e labels são minúsculos no enquadramento default. O recurso existe tecnicamente e desaparece experiencialmente.

### P2 — Densidade de ações sem priorização

Mover, conectar, adicionar hex, adicionar texto, layout, settings, undo, redo, fit, import, export, reset e ajuda competem no mesmo nível. Não há ação principal por contexto.

### P2 — Ausência de feedback de modo forte no canvas

O botão muda, cursor muda e aparece uma frase; o próprio canvas não cria uma linguagem suficientemente distinta para conectar, adicionar ou editar. Em telas pequenas a frase ocupa espaço e ainda assim não ensina o próximo alvo.

### P2 — Persistência local sem affordance de projeto/arquivo

O produto se apresenta como Studio, mas não há biblioteca de mapas, nome de arquivo, duplicação, versões, autosave recovery ou comparação. Parece uma página única com localStorage.

### P2 — Sem indicação de performance/capacidade

Não há expectativa de quantos hexágonos/rotas são suportados, nem degradação progressiva. O demo de 48 já força microescala.

## O que está genuinamente bom

- geometria e dados do demo passam nos testes;
- schema, sanitização de Markdown e routing possuem gates reais;
- console ficou limpo nos estados capturados;
- o drawer oferece profundidade de conteúdo real, não um modal falso;
- a linguagem visual é coerente entre mapa e painéis, embora ainda genérica;
- o entrypoint modular e o HTML inline renderizam o mesmo produto;
- import/export, persistência e API pública existem no pacote, ainda que não tenham sido exercitados visualmente nesta rodada.

## Ordem de reparo recomendada

1. **Decidir o produto responsivo:** desktop de autoria + mobile de leitura/navegação, ou paridade total touch. Hoje ele promete implicitamente paridade e não entrega.
2. **Trocar fit global por foco + overview:** piso tipográfico, LOD, índice de clusters e “voltar à seleção”.
3. **Recompor o chrome:** uma ação principal contextual, menu de arquivo e overflow responsivo; nunca controles simplesmente inacessíveis.
4. **Preservar contexto ao abrir drawers:** reframe da cena, split view real no desktop e bottom sheet/modal claro no mobile.
5. **Tornar relações protagonistas:** contraste, direção, legendas e inspeção causal legíveis.
6. **Fechar acessibilidade:** Pointer Events, teclado completo, ordem de foco, focus-visible, targets, contraste e reduced motion.
7. **Refazer onboarding pelo modelo mental:** organizar, decompor, recombinar e conectar — com uma primeira tarefa guiada.
8. **Criar uma identidade informacional própria:** menos “papel bege genérico”, mais visualização cuja forma e material codificam significado.

## Critério para sair de REJECT

- todo conteúdo principal legível sem zoom manual no estado inicial de cada viewport;
- nenhum item interativo fora do viewport sem meio explícito de navegação;
- touch e teclado comprovados para operações essenciais;
- drawer não cobre o objeto sem reframe ou sinalização;
- relações e direção legíveis em overview;
- reduced motion e focus-visible implementados;
- onboarding explica o modelo mental, não só gestos;
- recaptura desktop/tablet/mobile dos mesmos estados, console limpo e contraprova independente.

## Evidências

1. `screenshots/01-desktop-default-1440x900.png`
2. `screenshots/02-desktop-hex-drawer-1440x900.png`
3. `screenshots/03-desktop-axes-1440x900.png`
4. `screenshots/04-mobile-default-390x844.png`
5. `screenshots/05-mobile-hex-drawer-390x844.png`
6. `screenshots/06-tablet-default-1024x768.png`
7. `screenshots/07-desktop-help-1440x900.png`
8. `screenshots/08-official-entrypoint-1440x900.png`
