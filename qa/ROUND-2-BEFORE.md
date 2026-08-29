---
title: "HexMap UI/UX Round 2 — baseline anterior"
date: 2026-08-29
candidate: 6e2cb28cbf6259b4751a7b08194339a488c0ce39
status: reject
scope: visual-ux-adversarial
---

# HexMap UI/UX Round 2 — baseline anterior

> [!IMPORTANT]
> Veredito: **REJECT**. O baseline é funcional, mas ainda não sustenta uso confortável nem leitura confiável como ferramenta geral de mapeamento. Há dois bloqueadores diretamente reproduzidos: o drawer abre em **Dividir**, e uma movimentação válida de cluster pode degradar uma aresta a custo `26.026`, sem que o detector registre colisão.

## Vínculo da evidência

- Revisão auditada: `6e2cb28cbf6259b4751a7b08194339a488c0ce39`.
- URL renderizada: `http://127.0.0.1:8123/preview-inline.html`.
- Renderizador: Chromium/Playwright real, animações desativadas apenas na captura.
- Viewports: desktop `1440x900`, tablet `1024x768`, telefone `390x844`.
- Dados de execução: [[round-2-before/evidence.json]].
- Script reproduzível: [[round-2-before/capture_round2.py]].
- Não foram fornecidos brief visual, keyframes, ledger de assets ou protótipo de assinatura. Portanto identidade aprovada e paridade com intenção permanecem **UNKNOWN**, o que impede status de release candidate segundo o gate da auditoria.

## Matriz de evidências

| Estado | Desktop | Tablet | Telefone | Interação | Console/runtime |
|---|---|---|---|---|---|
| Overview | [[round-2-before/01-desktop-default-1440x900.png]] | [[round-2-before/01-tablet-default-1024x768.png]] | [[round-2-before/01-mobile-default-390x844.png]] | 48 hexágonos, 6 clusters, 6 relações | um 404 de recurso no desktop; nenhuma exceção JS capturada |
| Drawer de hexágono | [[round-2-before/02-desktop-drawer-default-1440x900.png]] | [[round-2-before/02-tablet-drawer-default-1024x768.png]] | [[round-2-before/02-mobile-drawer-default-390x844.png]] | aba Conteúdo; editor e preview simultâneos no desktop/tablet | estado interno contradiz expectativa de leitura inicial |
| Relação selecionada | [[round-2-before/03-desktop-relation-selected-before-drag-1440x900.png]] | UNKNOWN | UNKNOWN | handle e controles de curvatura visíveis | routing inicial sem colisões declaradas |
| Cluster movido | [[round-2-before/04-desktop-after-cluster-drag-1440x900.png]] | UNKNOWN | UNKNOWN | cluster `work`: `-130,+55` px; relações recalculadas | custo de `r6`: `0,0256` → `26.026,4269` |
| Relação após movimento | [[round-2-before/05-desktop-relation-selected-after-drag-1440x900.png]] | UNKNOWN | UNKNOWN | `r1` selecionável; `r6` permanece visualmente colapsada | custo de `r1`: `0,0341` → `0,2130` |
| Teclado, touch real, reduced motion, fallback, cold load, perda de contexto | UNKNOWN | UNKNOWN | UNKNOWN | não coberto nesta rodada | não autoriza alegação de aceite |

## Bloqueadores

### P0 — O roteamento aceita uma solução visualmente quebrada após drag de cluster

- **Estado:** desktop `1440x900`, mover o cluster “Organização do trabalho” 130 px à esquerda e 55 px para baixo.
- **Falha observada:** `r6` (“articula”, Coordenação → Organização do trabalho) passa de custo `0,025621` para `26.026,426903`. A linha e a seta deixam de comunicar a relação; resta essencialmente um chip “articula” espremido no encontro dos contornos. Ao mesmo tempo `hardCollisions=0` e `crossings=0`, ou seja, o diagnóstico interno considera aceitável um resultado perceptualmente perdido.
- **Critério violado:** relação deve continuar legível, direcional e exterior aos territórios em qualquer posição válida do drag.
- **Evidência:** [[round-2-before/04-desktop-after-cluster-drag-1440x900.png]] e `cluster_drag.routing_after` em [[round-2-before/evidence.json]].
- **Hipótese causal:** a função de custo está degenerando quando clusters ficam próximos/tangentes; contorno, label e comprimento útil da seta não entram como colisões duras. O reroute local também aceita um candidato com custo várias ordens de grandeza pior.
- **Menor reparo coerente:** recalcular todas as arestas incidentes durante/depois do drag; rejeitar candidatos cujo trecho útil ou distância seta→contorno fique abaixo de um mínimo; tratar contorno e label como obstáculos inflados; normalizar/limitar termos da função de custo; se todos os candidatos forem ruins, usar fallback ortogonal/curva curta exterior e expor estado “sem rota limpa”.
- **Rechecagem:** repetir exatamente o deslocamento do script; exigir todas as 6 relações renderizadas, seta e label separadas dos contornos, `hardCollisions=0` real e custo finito/na mesma ordem de grandeza do baseline. Acrescentar teste de varredura de posições ao redor dos quatro lados do cluster.

### P0 — O drawer de conteúdo abre no modo “Dividir”, não no modo de leitura

- **Estado:** clicar no hexágono “Autonomia” em qualquer viewport.
- **Falha observada:** o botão ativo é **Dividir**. Desktop e tablet mostram editor e preview lado a lado; no telefone o estado continua selecionado, mas só o editor é perceptível. O primeiro contato apresenta formulário e sintaxe Markdown em vez do conteúdo que a pessoa tentou consultar.
- **Critério violado:** seleção de um item deve priorizar compreensão; editar é uma ação deliberada posterior.
- **Evidência:** [[round-2-before/02-desktop-drawer-default-1440x900.png]], [[round-2-before/02-tablet-drawer-default-1024x768.png]], [[round-2-before/02-mobile-drawer-default-390x844.png]].
- **Hipótese causal:** o modo do drawer é inicializado/restaurado como `split`, e o breakpoint mobile oculta metade da visualização sem normalizar o estado selecionado.
- **Menor reparo coerente:** abrir sempre em **Ler** para nova seleção e nova sessão; preservar edição apenas quando a mesma nota possui edição não salva. Em mobile, nunca exibir “Dividir” como selecionado quando apenas um painel está disponível.
- **Rechecagem:** resetar e selecionar três hexágonos em sequência nos três viewports; **Ler** deve estar ativo, Markdown renderizado deve ocupar a área útil, e nenhum textarea deve estar visível até escolher **Editar**.

## Questões materiais remanescentes

### P1 — O overview desktop só cabe sacrificando legibilidade

- **Falha:** zoom automático em `52%`; nomes dentro dos hexágonos, metadados e chips das relações tornam-se microtexto. O sistema cabe, mas não é realmente lido sem zoom/seleção.
- **Evidência:** [[round-2-before/01-desktop-default-1440x900.png]].
- **Causa provável:** fit-to-all trata todos os seis territórios e títulos como obrigatoriamente simultâneos, sem nível semântico de detalhe.
- **Reparo:** criar LOD semântico: overview com títulos/contagens e relações dominantes; labels internos entram progressivamente em zoom legível. Reservar um zoom mínimo tipográfico em vez de apenas encaixar bounding box.
- **Rechecagem:** teste de leitura a 1440 px; títulos de território e relações devem ser compreensíveis sem zoom, e detalhes internos não devem parecer texto defeituoso.

### P1 — Tablet repete o desktop em miniatura em vez de recompor a tarefa

- **Falha:** zoom cai para `43%`; labels internas ficam menores ainda. O produto perde título, layout e parte das ações, substituídos por ícones sem label. O drawer ocupa cerca de 40% da tela e recorta o mapa à direita sem recomposição contextual.
- **Evidência:** [[round-2-before/01-tablet-default-1024x768.png]] e [[round-2-before/02-tablet-drawer-default-1024x768.png]].
- **Causa provável:** breakpoint apenas esconde controles e recalcula fit; não existe composição intermediária orientada à tarefa.
- **Reparo:** toolbar secundária acessível por rótulo/menu; modo overview com LOD; ao abrir drawer, foco/zoom no elemento e relação local, não manter o mapa inteiro comprimido atrás dele.
- **Rechecagem:** tablet deve permitir identificar território, item selecionado e ações primárias sem decifrar ícones ou texto microscópico.

### P1 — Mobile mostra um recorte sem orientação espacial suficiente

- **Falha:** um território domina corretamente, mas outro entra cortado abaixo, relações/chips surgem parcialmente nas bordas e não há indicação clara de posição no mapa ou próxima navegação. O status flutua sobre o conteúdo. A pessoa não sabe se deve rolar, arrastar ou buscar para avançar.
- **Evidência:** [[round-2-before/01-mobile-default-390x844.png]].
- **Causa provável:** crop de canvas contínuo sem mini-mapa, pager de territórios ou máscara de borda; barra de status fixa sobre a mesma zona de interação.
- **Reparo:** modo mobile deliberado com título do território atual, próximo/anterior ou mini-mapa, affordance de pan, relações locais filtradas e safe area reservada para status.
- **Rechecagem:** teste de primeira sessão: alcançar outro território e retornar usando uma affordance visível, sem depender de tentativa de gesto.

### P1 — Abertura do drawer remove o contexto que deveria explicar

- **Falha:** desktop/tablet não recompõem o mapa. O painel cobre Tecnologia/Recursos e pode esconder o destino de uma relação; o item selecionado permanece pequeno e deslocado. Em mobile o drawer é quase full-screen, mas deixa fragmentos do canvas visíveis e sem função atrás.
- **Evidência:** as três capturas `02-*-drawer-default-*`.
- **Causa provável:** drawer é overlay fixo sem câmera/foco coordenado e sem modalidade explícita por viewport.
- **Reparo:** desktop: deslocar/zoomar o foco para a área restante; tablet/mobile: sheet/modal claramente isolado, com retorno previsível ao mesmo foco.
- **Rechecagem:** abrir cada tipo de entidade e verificar que origem, destino e seleção continuam identificáveis ou que o modo é inequivocamente modal.

### P1 — As relações são subordinadas visualmente aos territórios

- **Falha:** linhas finas e claras, setas pequenas e chips minúsculos; em overview o mapa lê primeiro como seis ilhas independentes. A principal promessa relacional perde para contornos e preenchimentos.
- **Evidência:** [[round-2-before/01-desktop-default-1440x900.png]] e [[round-2-before/03-desktop-relation-selected-before-drag-1440x900.png]].
- **Causa provável:** stroke/contraste dimensionados em coordenadas do mundo e reduzidos pelo fit; seleção acrescenta handle, mas não produz destaque sistêmico origem→relação→destino.
- **Reparo:** espessura e hit target em espaço de tela; realce completo ao hover/seleção; fade controlado do não relacionado; labels com tipografia mínima garantida.
- **Rechecagem:** identificar direção e verbo das seis relações a 1440 px e rastrear uma relação selecionada sem procurar sua ponta.

### P2 — Barra superior é grande, mas ações secundárias viram hieróglifos

- **Falha:** a barra ocupa uma faixa nobre; ao mesmo tempo usa dez ícones quadrados sem labels claros. No tablet/mobile, ações somem ou ficam ainda mais ambíguas.
- **Evidência:** capturas overview nos três viewports.
- **Causa provável:** prioridade baseada em quantidade de comandos, não em frequência/contexto; iconografia genérica e ausência de agrupamento progressivo.
- **Reparo:** manter Mover/Conectar/Criar como ações primárias rotuladas; agrupar projeto, visão e histórico em menus nomeados; tooltips não substituem rótulos essenciais.
- **Rechecagem:** teste de reconhecimento sem hover para abrir projeto, buscar, desfazer e ajuda.

### P2 — A instrução persistente compete com o mapa e descreve mecânica demais

- **Falha:** o pill “Arraste hexágonos...” ocupa o centro superior em todas as sessões; no tablet quebra em duas linhas. Repete gestos, mas não ajuda a interpretar clusters e relações.
- **Evidência:** capturas overview desktop/tablet.
- **Causa provável:** onboarding permanente usado como compensação para affordances pouco autoexplicativas.
- **Reparo:** dica contextual descartável na primeira sessão; ajuda conceitual sob demanda; feedback direto durante drag sobre mover versus recombinar.
- **Rechecagem:** segunda abertura não deve reservar espaço à dica; durante drag, feedback deve dizer explicitamente o resultado antes do drop.

### P2 — O drawer tem densidade e hierarquia de formulário administrativo

- **Falha:** título e resumo editáveis aparecem antes do corpo; abas, três modos e dois painéis criam muitas superfícies simultâneas. A leitura editorial perde fluidez e a interface parece um CMS lateral, não exploração espacial.
- **Evidência:** capturas drawer desktop/tablet/mobile.
- **Causa provável:** edição, inspeção e leitura compartilham a mesma composição, sem progressive disclosure.
- **Reparo:** leitura como estado dominante; metadados resumidos e recolhíveis; edição abre controles necessários sem duplicar preview por padrão.
- **Rechecagem:** medir área acima da dobra dedicada ao conteúdo lido versus controles; conteúdo deve dominar.

### P2 — Falha de recurso gera ruído de console

- **Falha:** um `404 (File not found)` ocorreu no desktop durante carga.
- **Evidência:** `errors` em [[round-2-before/evidence.json]].
- **Causa provável:** favicon ou asset relativo ausente; URL exata não foi capturada nesta rodada.
- **Reparo:** instrumentar response URL e eliminar a requisição ausente.
- **Rechecagem:** cold load com console e network zerados de 4xx/5xx.

## Ordem recomendada de correção

1. Corrigir invariantes do routing e criar varredura automatizada de drag.
2. Tornar **Ler** o estado inicial real e coerente em todos os breakpoints.
3. Dar protagonismo e espessura estável às relações.
4. Implementar LOD do overview e recomposição com drawer.
5. Autorar tablet/mobile como tarefas próprias, incluindo orientação espacial.
6. Simplificar topbar, onboarding e densidade do drawer.
7. Fechar gates ainda desconhecidos: teclado, touch físico, reduced motion, fallback e cold load/network.

## Critério de aceite da próxima rodada

O próximo candidato só deve receber `ACCEPT WITH KNOWN GAPS` se: nenhum drag válido produzir relação perdida/tangente; drawer abrir em leitura; overview comunicar clusters **e** relações; tablet/mobile tiverem navegação intencional; console/network estiverem limpos; e as mesmas capturas forem refeitas depois das correções. Sem brief/keyframes, identidade e distintividade continuarão como risco conhecido, nunca como paridade comprovada.
