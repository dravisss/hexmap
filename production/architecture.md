# Arquitetura proposta — renderer Three.js do HexMap

## Decisão central

O renderer 3D é um adapter de projeção do mapa canônico, não um segundo
editor. `app.js` continua dono de conteúdo, comandos, undo/redo, persistência e
mutação topológica. O módulo Three.js recebe snapshots imutáveis e emite
intenções tipadas.

```mermaid
flowchart LR
  M[Mapa canônico 1.0.0] --> P[ProjectionAdapter]
  P --> V2[Renderer 2D atual]
  P --> V3[ThreeMapView]
  V3 --> I[Intentions: select move connect camera]
  I --> C[Command layer existente]
  C --> M
  M --> D[DOM: labels drawer controls a11y]
```

Nenhum evento do canvas grava diretamente em `map.hexagons`, `clusters` ou
`relations`.

## Runtime escolhido

- Vanilla Three.js fixado inicialmente em `three@0.185.1`.
- `WebGLRenderer`; WebGPU fica fora da primeira release.
- build ESM com bundle local e sourcemap de release separado;
- renderização sob demanda, com RAF apenas durante damping/transições;
- uma única instância de renderer e uma única cena por view ativa.

R3F foi rejeitado porque React não possui a UI atual e não adicionaria valor
suficiente para justificar dois modelos de lifecycle.

## Estrutura de módulos proposta

```text
renderers/three/
├── index.js                    # API pública createThreeMapView
├── ThreeMapView.js             # lifecycle e adapter de intenções
├── core/
│   ├── RendererRuntime.js      # renderer, color, context, resize
│   ├── RenderScheduler.js      # invalidation + RAF transitório
│   ├── SceneRegistry.js        # referências estáveis, sem traverse/frame
│   └── ResourceLedger.js       # ownership e dispose-once
├── projection/
│   ├── MapProjection.js        # q/r + layout → XZ
│   ├── ElevationScale.js       # field → Y + legenda
│   └── LabelProjection.js      # world → DOM e collision budget
├── scene/
│   ├── HexCellBatch.js         # InstancedMesh + id/instance registry
│   ├── ClusterMembrane.js      # hull/contours determinísticos
│   ├── RelationBatch.js        # linhas + arrowheads instanciadas
│   ├── SelectionRig.js         # focus, ghost, vacancy, insertion
│   ├── CameraRig.js            # ortográfica oblíqua/planta/mobile
│   └── LightingRig.js          # env + direção por quality tier
├── interaction/
│   ├── PointerPicking.js       # Raycaster, instanceId → entity id
│   ├── StructuralDrag.js       # state machine, não muta mapa
│   └── ViewControls.js         # pan/zoom/rotação limitada
├── assets/
│   ├── MaterialLibrary.js
│   └── AssetLifecycle.js
└── quality/
    ├── QualityGovernor.js
    └── DebugOverlay.js
```

O build proposto gera `assets/three/hexmap-three.bundle.js`. `node_modules`
nunca entra no wheel/ZIP; o bundle e os assets derivados entram.

## Contratos públicos

```js
const view = createThreeMapView({
  canvas,
  overlayRoot,
  getMap,
  dispatchIntent,
  quality,
  reducedMotion,
});

view.setMap(mapSnapshot);
view.setSelection({type: 'hexagon', id: 'autonomy'});
view.setTool('move');
view.setViewport({mode: 'oblique', center, zoom, azimuth, tilt});
view.fit();
view.pause();
view.resume();
view.dispose();
```

Intenções emitidas:

```js
{type: 'select', entityType: 'hexagon', id}
{type: 'preview-move', id, from, candidate}
{type: 'commit-move', id, candidate}
{type: 'cancel-move', id}
{type: 'connect', sourceId, targetId}
{type: 'viewport-change', viewport}
```

`commit-move` é validada novamente pelo core antes de qualquer mutação.

## Projeção de dados

| Dado atual | Projeção 3D |
| --- | --- |
| `hexagon.q/r` | posição `X/Z` usando a mesma base axial de `hex.js` |
| `hexagon.fields[field]` | escala de altura `Y`, normalizada e legendada |
| `clusterId` + adjacency | membrana/hull e contornos |
| `cluster.color` | `instanceColor`/fio, com contraste corrigido |
| `relations[]` | curva 3D baixa/alta + arrowhead |
| seleção/tool | rig transitório; nunca serializado como dado |
| `annotations[]` | DOM projetado; não vira mesh de texto |

Se precisarmos persistir preferências 3D, usar uma única extensão permitida pelo
contrato existente:

```json
{
  "x-hexmap-3d": {
    "version": "0.1.0",
    "elevationField": "completude",
    "camera": {"mode": "oblique", "zoom": 1.2, "azimuth": -8, "tilt": 34}
  }
}
```

Não adicionar propriedades acidentais a hexágonos/clusters.

## Geometria e batching

### Células

- geometria procedural própria `RoundedHexPrismGeometry` com UVs estáveis;
- no máximo duas partes instanciadas: corpo/top e borda de seleção;
- `instanceColor` para famílias cromáticas;
- matriz por instância controla posição, altura e lift;
- registry bidirecional `instanceId ↔ hexagon.id` reconstruído somente quando a
  coleção muda;
- bounding boxes/spheres recalculadas após mudanças estruturais.

### Membranas

- derivar contorno dos membros com funções de hull atuais;
- preencher uma `ShapeGeometry` fina e gerar 2–3 contornos offset;
- durante drag, animar apenas ghost/outline; reconstruir triangulação em
  intervalos controlados e no commit, não a cada pointermove;
- sem cloth solver, soft-body ou alocação por frame.

### Relações

- curvas derivadas do router atual e elevadas para Y fixo;
- linhas espessas product-owned/Three addons, agrupadas por estado/material;
- arrowheads instanciadas;
- active relation ganha contraste, não bloom;
- rebuild apenas quando endpoints/routing mudam.

## Labels e acessibilidade

Não usar `CSS2DRenderer` como contrato principal porque a documentação limita
seu suporte a browser/display zoom de 100%, enquanto o HexMap testa zoom/reflow.

Em vez disso:

- `LabelProjection` projeta pontos por `Vector3.project(camera)` para um overlay
  DOM de propriedade do produto;
- cada célula elegível possui botão/foco DOM com nome acessível;
- semantic zoom limita labels visíveis por prioridade e colisão;
- canvas pode ser decorativo para leitores de tela porque a mesma seleção,
  conteúdo e comandos existem no DOM;
- teclado/touch disparam as mesmas intenções do raycast.

## State machine do movimento estrutural

```text
idle
  → armed
  → lifting
  → dragging(valid | invalid)
  → awaiting-confirmation
  → committing → idle
  ↘ canceling → idle
```

Cada transição possui entrada, saída e cleanup. `Escape`, perda de foco,
mudança de tool, resize crítico ou unmount executam `canceling`.

## Câmera

- `OrthographicCamera` com `MapControls` adaptado;
- left drag/touch de um dedo pertence à ferramenta ativa; pan usa background;
- rotação só por gesto secundário/controle explícito;
- limites de tilt e azimute impedem oclusão destrutiva;
- pointer offset vive em child rig, nunca altera endpoints authored;
- `fit()` considera labels, drawer e safe zones, não apenas bounds 3D.

## Renderer e materiais

- `outputColorSpace = SRGBColorSpace`;
- base color em sRGB; normal/roughness/AO sem color space;
- tone mapping e exposure fixos por direção, não por asset;
- DPR por tier; `ResizeObserver` no container;
- shadow map atualiza apenas em mudanças; low tier usa contact cue procedural;
- nenhum post-processing no baseline.

## Publicação e local-first

O contrato atual não busca imagens externas ao publicar. A view 3D deve manter
essa propriedade:

1. assets aprovados são copiados e derivados localmente;
2. bundle JS inclui Three.js e addons realmente usados;
3. standalone inclui poster 2D e assets 3D locais;
4. falha de canvas/context/asset troca para o 2D sem loader infinito;
5. `hexmap publish` continua emitindo HTML/SVG acessível; um formato 3D só
   passa a default depois de parity e budget comprovados.

## Testes de integração obrigatórios

- mesmo mapa e seleção ao alternar 2D ↔ 3D repetidamente;
- reload com preferência 3D e com extensão desconhecida;
- move forward/reverse, cancel, invalid destination e commit;
- split/merge e remapeamento de relações idênticos ao core 2D;
- search/filter, drawer, undo/redo e import/export sem divergência;
- resize, orientação, hidden-tab, context loss, asset failure;
- mount/unmount em loop retorna calls/textures/geometries ao baseline;
- keyboard, touch, reduced motion e 200% zoom.

## Paridade para release

O modo 3D só pode ser publicado como estável quando selecionar, ler, buscar,
mover, cancelar, confirmar, conectar, desfazer/refazer e salvar produzem o
mesmo mapa canônico do renderer 2D. Ferramentas não suportadas devem ficar
claramente indisponíveis; não podem parecer funcionar.
