# Creative direction — Trama relacional viva

Status: escolhida pelo usuário em 2026-08-29.

## Tese

O HexMap é um tecido editorial que se reorganiza. Cada célula é uma unidade de
conhecimento encadernada; cada cluster é o campo de tensão produzido pelas
adjacências; cada relação é um fio dirigido entre estruturas.

3D é necessário para distinguir posição, profundidade semântica e estado de
movimento sem apagar a clareza do mapa.

## Rotas comparadas

### A — Atlas estratigráfico editorial

Cerâmica/papel mineral, campos topográficos e arcos de latão. Boa continuidade
com a identidade atual e excelente legibilidade, mas a assinatura era
principalmente material; explicava pouco a recombinação.

Evidência: [`evidence/mockups/route-a-stratigraphic-atlas-desktop.png`](evidence/mockups/route-a-stratigraphic-atlas-desktop.png)

### B — Observatório de conhecimento

Prismas escuros, sinais instrumentais e inspector analítico. Forte para métricas
e altura, mas aproximava o produto de dashboards/cyber e se afastava da
materialidade editorial existente.

Evidência: [`evidence/mockups/route-b-knowledge-observatory-desktop.png`](evidence/mockups/route-b-knowledge-observatory-desktop.png)

### C — Trama relacional viva — escolhida

Fibra natural, borda de bio-resina, membranas derivadas e fios de relação. Foi a
única rota em que o momento memorável é também uma operação real: retirar uma
célula, ver a ausência, antecipar o destino e confirmar a recombinação.

Evidências:

- [`desktop aprovado`](evidence/mockups/route-c-user-approved-desktop.png)
- [`exploração desktop original`](evidence/mockups/route-c-relational-fabric-desktop.png)
- [`keyframe mobile`](evidence/mockups/route-c-relational-fabric-mobile.png)

## Momento assinatura

`lift → vacancy → valid destinations → insertion preview → commit/revert`

1. Press/drag intencional eleva a célula em `+0.32u`.
2. O ponto de origem conserva um ghost tracejado e a membrana mostra a tensão
   que será desfeita.
3. Apenas destinos topologicamente válidos recebem preview.
4. Relações da célula usam rotas transitórias sem alterar o mapa canônico.
5. Drop abre confirmação inequívoca; `Escape/Cancelar` reverte ao rest state.
6. Commit executa a mutação existente, recalcula adjacency/cluster/relações e
   anima para o novo estado.

### Dois comportamentos quietos

- hover/foco: borda de resina ganha contraste, elevação máxima `+0.04u`;
- mudança de filtro/semantic zoom: labels e fios fazem crossfade curto sem
  deslocar a topologia.

## Tokens de mundo

| Token | Valor inicial |
| --- | ---: |
| raio axial de uma célula | `1.00u` |
| gap visual entre células | `0.08u` |
| altura neutra | `0.18u` |
| domínio de altura por dado | `0.18–0.82u` |
| hover/foco | `+0.04u / +0.08u` |
| lift de drag | `+0.32u` |
| membrana | `Y=0.018u` |
| fios baixos/altos | `Y=0.24u / 0.38u` |
| duração de foco | `140ms` |
| lift/settle | `180ms / 220ms` |
| commit topológico | `260ms` |

`Y` é elevação. O grid axial é projetado no plano `XZ`.

## Câmera e composição

- desktop: ortográfica, azimute `-8°`, inclinação `34°`, rotação limitada a
  `24–42°`, retorno à planta sempre visível;
- mobile: ortográfica, inclinação `24°`, label budget menor, bottom sheet e
  ações de confirmação ao alcance do polegar;
- modo planta: `90°`, mesma seleção, mesmo zoom lógico;
- pan/zoom preservam o comportamento mental de um mapa; não há free-flight;
- durante a ferramenta Mover, um dedo/mouse move células; rotação exige gesto
  separado e nunca rouba o drag principal.

## Tipografia e UI

- UI/controles: `Inter, ui-sans-serif, system-ui` como no produto atual;
- títulos editoriais: `Georgia, Times New Roman, serif` como no produto atual;
- labels continuam HTML, limitados por prioridade e colisão;
- parágrafos, Markdown e edição ficam no drawer/bottom sheet.

## Paleta funcional inicial

| Papel | Cor |
| --- | --- |
| fundo oat | `#F4EFE5` |
| bone/high surface | `#FFFDF8` |
| tinta | `#2E2B29` |
| trabalho/terracotta | `#C99068` |
| governança/mist | `#AAB9C9` |
| tecnologia/lichen | `#9BA184` |
| coordenação/straw | `#B7A97D` |
| informação/lilac | `#A79DAE` |
| recursos/lake | `#9BB4B1` |
| seleção cobalt | `#327FCE` |

Cor não é o único sinal: seleção também usa contorno, elevação e ghost.

## Material e luz

- célula: base PBR mate, fibra em microescala, roughness alta e borda de
  resina translúcida muito discreta;
- membrana: malha plana derivada, fill quase transparente, duas ou três curvas
  de contorno e textura de fibra em escala maior;
- relações: fios opacos, sem glow, com seta inequívoca;
- luz: environment de estúdio difuso + uma luz direcional ampla;
- sem pós-processamento no tier base; contact shadow real só se o budget passar.

## Estados reduzidos e falhas

- `prefers-reduced-motion`: sem spring/damping; rest, vacancy e destino são
  estados estáticos instantâneos;
- low quality: sem normal map, translucidez ou shadow update dinâmico;
- asset failure: material procedural mate preserva toda semântica;
- WebGL/context failure: volta ao mapa 2D composto, mantendo seleção e edição.

## Cinco anti-padrões específicos

1. Fazer a membrana parecer água, ilha, terreno ou organismo literal.
2. Usar altura para “ficar bonito” quando não existe campo selecionado.
3. Renderizar labels/parágrafos como texturas do canvas.
4. Permitir câmera que esconda destinos, setas ou o ponto de origem.
5. Aceitar o mockup como prova de responsividade, performance ou acessibilidade.

## Gate da direção

**Aprovado para signature prototype.** Há tese, comparação, assinatura, assets
plausíveis e keyframes desktop/mobile. Os números acima são tokens de handoff,
não medições de runtime.
