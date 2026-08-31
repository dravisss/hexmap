# World ledger — Trama relacional viva

## Convenções

- unidade: raio de uma célula = `1u`;
- eixos: `Y` para cima; mapa axial no plano `XZ`;
- origem: centro dos bounds do mapa após projeção;
- uma autoridade para progresso de transição por interação;
- rest state sempre reproduzível a partir de mapa + preferências 3D.

## Scene graph

```text
Scene
├── EnvironmentGroup
│   ├── BackgroundPlane
│   ├── EnvironmentMap
│   └── KeyLight
├── MapRoot
│   ├── ClusterMembranes
│   ├── RelationLowLayer
│   ├── CellBodies (InstancedMesh)
│   ├── CellEdges (InstancedMesh)
│   ├── RelationHighLayer
│   └── SelectionRig
├── CameraRig
│   ├── AuthoredCameraRoot
│   └── InteractionOffset
└── DebugGroup
```

Labels, inspector, toolbar, legends e a11y proxies vivem fora da cena, no DOM.

## Grupos e ownership

| Grupo | Dono | Atualiza quando | Recursos | Fallback | Dispose |
| --- | --- | --- | --- | --- | --- |
| renderer/context | `RendererRuntime` | resize/quality/context | canvas, renderer, PMREM | view 2D | context, renderer, observers |
| environment | `LightingRig` | asset/tier | env texture, lights, shadow map | hemispheric + key light | texture, target, lights |
| cells | `HexCellBatch` | coleção/posição/cor/altura | shared geometry/material, instance buffers | material procedural | buffers, geometry, material |
| membranes | `ClusterMembraneRegistry` | membership/commit | shape geometries, texture | outlines simples | cada geometry/material |
| relations | `RelationBatch` | endpoints/routing/filter | line buffers, arrow instances | rotas 2D/DOM | buffers/material |
| selection | `SelectionRig` | selection/tool/drag | ghost, outline, insertion proxy | DOM outline | transient geometry/material |
| camera | `CameraRig` | viewport/resize | camera, controls | 2D viewport | listeners/controls |
| labels | `LabelProjection` | camera/semantic zoom/map | DOM nodes, observers | drawer/list | nodes/listeners/observers |
| assets | `AssetLifecycle` | load/retire | textures/image bitmaps | procedural | texture.dispose + bitmap.close |
| scheduler | `RenderScheduler` | invalidation/motion | RAF/visibility listener | render estático | RAF/listeners |

## Asset lifecycle

```text
idle → queued → loading → ready
                  ↘ failed
ready | failed → retired → disposed
```

Um load que termina depois de `retired` é descartado e disposed antes de
qualquer attach. Nenhum recurso é disposed duas vezes.

## Camera endpoints

| Estado | Desktop | Mobile | Reduced motion |
| --- | --- | --- | --- |
| overview oblíquo | tilt 34°, azimuth -8° | tilt 24°, azimuth 0° | igual, sem damping |
| planta | tilt 90°, azimuth 0° | tilt 90°, azimuth 0° | corte instantâneo |
| focus | center na seleção, safe zone do drawer | center acima do bottom sheet | corte/curta transição linear |
| drag | câmera fixa por default | câmera fixa; edge-pan controlado | câmera fixa |

## Canais de estado

| Canal | Rest | Peak | Reverse/cancel |
| --- | --- | --- | --- |
| cell lift | `0` | `+0.32u` | retorna a `0` |
| origin ghost | oculto | tracejado 0.72 opacity | fade curto |
| destination | oculto | anel + fill leve | remove |
| membrane | final | origem/destino preview | restaura snapshot |
| relations | rota canônica | rota transitória | restaura canônica |
| labels | normal budget | selected + clusters only | normal budget |

## Invariantes

- nada é alocado no loop de frame;
- registries são indexados, não descobertos por `scene.traverse()` por frame;
- delta é clampado após suspensão de tab;
- hidden tab e offscreen pausam RAF, raycast e animação;
- mudanças assíncronas verificam generation/owner antes de attach;
- `dispose()` remove RAF, observers, listeners, controls, textures, targets,
  materials, geometries, ImageBitmap e renderer exatamente uma vez.
