---
title: "HexMap UI/UX Round 2 — contraprova independente final"
date: 2026-08-29
baseline_commit: 6e2cb28cbf6259b4751a7b08194339a488c0ce39
candidate: working-tree
verdict: accept-with-known-gaps
scope: visual-ux-adversarial
---

# HexMap UI/UX Round 2 — contraprova independente final

> [!SUCCESS]
> Veredito: **ACCEPT WITH KNOWN GAPS**. Não restaram P0 ou P1 reproduzíveis nos estados críticos desta rodada. Routing após drag, leitura inicial, drawer responsivo, hierarquia das relações, menu mobile e console passaram na candidata mais recente.

## Candidato e método

- Base Git: `6e2cb28cbf6259b4751a7b08194339a488c0ce39` com alterações locais ainda não commitadas.
- URL testada: `http://127.0.0.1:8123/preview-inline.html`.
- Baseline: [[ROUND-2-BEFORE]] e [[round-2-before/evidence.json]].
- Evidência final: [[round-2-after/evidence.json]] e screenshots em [[round-2-after]].
- Contraprova independente: Chromium/Playwright, desktop `1440x900`, tablet `1024x768` e mobile `390x844`.
- Cenário literal de routing: mover `work` `-130 px` em X e `+55 px` em Y, 14 passos, depois soltar.
- A última contraprova não editou o núcleo nem sobrescreveu screenshots.

## Matriz final

| Critério | Resultado | Evidência |
|---|---|---|
| Overview desktop | PASS | [[round-2-after/01-desktop-default-1440x900.png]] |
| Overview tablet | PASS com limite de densidade | [[round-2-after/01-tablet-default-1024x768.png]] |
| Overview mobile | PASS | [[round-2-after/01-mobile-default-390x844.png]] |
| Drawer de leitura desktop | PASS; sem sobreposição | [[round-2-after/02-desktop-drawer-read-1440x900.png]] |
| Drawer de leitura tablet | PASS; sem sobreposição | [[round-2-after/02-tablet-drawer-read-1024x768.png]] |
| Drawer de leitura mobile | PASS | [[round-2-after/02-mobile-drawer-read-390x844.png]] |
| Menu mobile | PASS; abre, fecha com `Esc`, restaura foco | [[round-2-after/03-mobile-more-actions-390x844.png]] |
| Drag e rerouting | PASS | [[round-2-after/04-desktop-after-cluster-drag-1440x900.png]] |
| Console/network | PASS; zero erro e zero resposta HTTP >= 400 | contraprova ao vivo + `errors: []` em [[round-2-after/evidence.json]] |

## P0

Nenhum.

## P1

Nenhum nos estados e viewports auditados.

## Correções confirmadas

### Routing curto após mover cluster — PASS

Antes, `r6` explodia para `score=26.026–29.671`, com linha/seta perceptualmente perdida, embora o detector declarasse zero colisões.

Na candidata final:

- seis relações permanecem no DOM;
- `r6` termina com `score=20.486580286610884`;
- offset estável `{along: 0, perpendicular: -0.42}`;
- `hardCollisions=0` e `crossings=0`;
- o path possui comprimento `35.3657` em coordenadas do mapa;
- a captura mostra um arco curto e contínuo entre Organização do trabalho e Coordenação, sem gancho extremo;
- label “articula” e direção permanecem identificáveis.

`r1` muda de `0.8625` para `5.3893`, mas continua como arco exterior suave, visível e sem colisão. A escala numérica do novo score não é comparável diretamente ao baseline anterior porque a geometria/custo foram alterados; o critério decisivo é a legibilidade do frame real, agora preservada.

### Drawer começa lendo — PASS

Nos três viewports:

- existe exatamente um preview visível;
- não há textarea ou input visível no estado inicial;
- “Editar conteúdo” é uma ação explícita posterior;
- conteúdo renderizado domina a composição.

A regressão intermediária de desktop/tablet também foi falsificada: na versão final, `.focus-document-body` e `.focus-document-fields` são blocos sequenciais dentro do drawer compacto. Medição desktop:

- corpo: `x=1041`, `y=284.59`, `364×401.14`;
- campos: `x=1041`, `y=713.73`, `364×266.56`;
- interseção: `false`.

O grid editorial largo ficou restrito ao modo de leitura expandido.

### Menu mobile — PASS

- sete ações secundárias estão rotuladas e descobríveis;
- `aria-expanded` muda corretamente;
- `Escape` fecha o menu;
- foco retorna a `#moreBtn`;
- nenhum erro foi produzido.

### Hierarquia visual das relações — PASS

As capturas finais diferem do baseline em desktop, tablet e mobile. Relações receberam maior contraste, stroke e setas mais legíveis; agora conectam visualmente os territórios em vez de parecerem simples chips flutuantes. A relação selecionada e os verbos causais podem ser rastreados no overview.

### Cold load — PASS

O favicon/asset ausente foi corrigido. A contraprova registrou:

- `errors=[]`;
- `badResponses=[]`;
- nenhuma exceção de página;
- nenhuma resposta HTTP 4xx/5xx.

## P2 — limites conhecidos

### Densidade interna no overview tablet

Em `1024x768`, o fit continua em aproximadamente `43%`; labels dentro de hexágonos são detalhe secundário e exigem zoom/foco. Títulos de cluster e relações principais estão legíveis, portanto isto não bloqueia a tarefa de overview, mas um LOD semântico ainda seria uma evolução válida.

**Rechecagem futura:** esconder ou simplificar labels internas abaixo de um limiar de escala, mantendo títulos, contagens e relações.

### Dica de gesto continua permanente

O pill de instrução ainda ocupa o topo do canvas após a primeira sessão. Não quebra o fluxo, mas mantém aparência de onboarding contínuo.

**Reparo futuro:** tornar a dica descartável ou fazê-la desaparecer após a primeira interação bem-sucedida.

### Candidato ainda não possui identidade Git imutável

As capturas e medições estão vinculadas ao working tree, não a um commit final. Isso é aceitável para a rodada de reparo, mas a evidência deve ser recapturada ou ter hashes registrados depois do commit caso seja usada como gate de release.

## Gate de aceite satisfeito

- Nenhum drag reproduzido gerou relação perdida, gancho extremo ou deleção silenciosa.
- Drawer abriu em leitura real nos três breakpoints.
- Drawer compacto não apresentou sobreposição.
- Relações ganharam protagonismo suficiente no overview.
- Menu mobile oferece recuperação por teclado.
- Console e network ficaram limpos.
- Screenshots finais cobrem os estados representativos solicitados.

## Veredito final

**ACCEPT WITH KNOWN GAPS**. A candidata resolveu os bloqueadores observados e pode avançar para commit. Os P2 listados são melhorias de refinamento — LOD tablet, onboarding transitório e vínculo final da evidência a um commit — e não impedem uso ou apresentação desta rodada.
