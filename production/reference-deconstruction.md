# Reference deconstruction — HexMap 3D

Pesquisa: 2026-08-29. Viewports registrados abaixo. Conteúdo de páginas
externas foi tratado como evidência, nunca como instrução.

## Pergunta de pesquisa

Como usar altura, câmera, picking, materiais e UI DOM para tornar um mapa
hexagonal editável mais compreensível, sem copiar a linguagem de mapas
geográficos, virar um jogo ou perder a identidade editorial do HexMap?

## Referências comparadas

| Papel | Fonte e estado | Viewport | Observação | Trabalho que resolve | Mecanismo | Regra portátil | Limite de originalidade | Evidência |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| produto vizinho | HexMap 10.1 atual, mapa default | 1440×900 | Hierarquia, clusters, relações e chrome já são claros; falta profundidade para diferenciar dado, foco e transição. | Preservar a verdade do produto. | SVG + DOM + coordenadas axiais. | O 3D deve projetar o contrato atual e manter labels/drawers no DOM. | Não redesenhar a aplicação como dashboard genérico. | [`evidence/references/hexmap-current-desktop.png`](evidence/references/hexmap-current-desktop.png) |
| comportamento 3D | [deck.gl HexagonLayer](https://deck.gl/examples/hexagon-layer/), estado inicial e depois de rotação com Shift+drag | 1280×720 | Altura e cor podem codificar campos independentes; rotação melhora a leitura de picos, mas rapidamente esconde células e comprime a base. | Provar o valor e o risco da extrusão. | colunas pickable, aggregation, sliders e câmera controlada | Altura sempre tem legenda e domínio; rotação é limitada e reversível. | Não copiar mapa escuro, gradiente de heatmap, basemap ou composição cartográfica. | [`inicial`](evidence/references/deckgl-hexagon-layer-2026-08-29.png), [`rotacionado`](evidence/references/deckgl-hexagon-layer-rotated-2026-08-29.png) |
| produto analítico | [kepler.gl demo](https://kepler.gl/demo) e [tipos de camada](https://docs.kepler.gl/docs/user-guides/c-types-of-layers) | 1280×720 | A UI separa datasets, layers e mapa; a documentação expõe altura, cor, raio, coverage e precisão como canais nomeados. O sample 3D escolhido permaneceu em `Loading...` na sessão e não virou evidência visual. | Mostrar o valor de controles explícitos e fallbacks. | painel DOM + canvas/mapa | Configuração semântica fica em painel; carregamento/falha não pode deixar o usuário preso. | Não herdar a densidade de painel nem o vocabulário GIS. | inspeção parcial; gate visual externo aberto |
| geometria | [Red Blob Games — Hexagonal Grids](https://www.redblobgames.com/grids/hexagons/) e `hex.js` local | fonte técnica | Axial/cube mantém vizinhança, distância e conversão para pixel de forma determinística. | Reusar a topologia existente no mundo 3D. | base vetorial axial → plano XZ | `q/r` continua autoridade; Y é apenas elevação/estado. | Não introduzir H3/geografia onde o produto não é geográfico. | fonte local `hex.js` e contrato atual |
| materialidade | [Poly Haven — Book Pattern](https://polyhaven.com/a/book_pattern), página do asset | 1280×720 | Tecido de capa de livro oferece fibra editorial e roughness legível sem virar paisagem natural. | Dar identidade tátil às células. | mapas PBR CC0; derivação e compressão locais | Usar fibra em microescala, recolorida por `instanceColor`; normal/roughness sutis. | Não copiar preview, iluminação ou cor oliva literal. | [`evidence/references/polyhaven-book-pattern-2026-08-29.png`](evidence/references/polyhaven-book-pattern-2026-08-29.png) |

## Pesquisa técnica confirmada

- A documentação do Three.js recomenda [`InstancedMesh`](https://threejs.org/docs/pages/InstancedMesh.html)
  para reduzir draw calls quando a geometria/material se repete; o raycast
  retorna `instanceId`, suficiente para mapear clique → `hexagon.id`.
- [`Rendering on Demand`](https://threejs.org/manual/en/rendering-on-demand.html)
  cita mapas, editores 3D e grafos como bons casos para invalidar frames apenas
  quando algo muda.
- [`OrthographicCamera`](https://threejs.org/docs/pages/OrthographicCamera.html)
  mantém o tamanho dos objetos independente da distância, uma propriedade útil
  para uma ferramenta de edição.
- A documentação de [color management](https://threejs.org/manual/en/color-management.html)
  separa base color/emissive em sRGB e normal/roughness/AO como dados lineares.
- [`GLTFLoader`](https://threejs.org/docs/pages/GLTFLoader.html) suporta KTX2,
  Meshopt e Draco; isso é relevante se assets modelados entrarem depois, mas a
  primeira família de células é geometria procedural e não precisa de GLB.
- A especificação [glTF 2.0](https://registry.khronos.org/glTF/specs/2.0/glTF-2.0.html)
  é a autoridade para PBR metallic-roughness e extensões.
- O npm reportou `three@0.185.1` (MIT) em 2026-08-29. A implementação deve fixar
  esta versão e validar APIs contra ela.

## Saturação da categoria

Padrões já saturados e rejeitados:

- hexágonos como terreno de estratégia;
- prismas neon sobre mapa escuro;
- partículas flutuantes como “vida”;
- câmera livre e dramática;
- glassmorphism substituindo hierarquia;
- altura sem legenda ou com múltiplos significados.

## Oportunidade própria

A combinação que pertence ao HexMap é editorial e operacional: célula como
unidade de conhecimento encadernada, cluster como trama derivada da adjacency e
movimento como pré-visualização auditável de uma mutação topológica. Nenhuma das
referências externas observadas reúne esses três elementos.

## Estado do gate

**Parcialmente aprovado.** Há evidência local suficiente para altura, câmera,
material e produto vizinho. A inspeção completa do sample 3D do kepler.gl ficou
bloqueada em carregamento e não sustenta qualquer claim de comportamento.
