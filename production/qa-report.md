# HexMap 3D — relatório de QA em andamento

Data: 2026-08-29  
Worktree: `codex/hexmap-3d-product`  
Status: gates de runtime parcialmente provados; release final ainda não liberado.

## Desktop visual — 1440 × 900

- Renderer: Three.js r185, câmera ortográfica, DPR observado `1.00` (cap `1.50`).
- Cena rest: `17` draw calls, `117.778–117.786` triângulos, `6` texturas.
- Safe zone: label superior de Tecnologia em `155px`; faixa de instrução termina em `119px`.
- Sem erro de renderer observado.
- Construção visual: base + capa insetada, bevel arredondado, fibra procedural,
  normal map CC0, inlays, contact shadow, membranas suavizadas e fios dirigidos.

## Interação canônica

- Hit-test direto: `lastPointerHit=authority`.
- Click: `lastInteraction=select:authority`, drawer canônico aberto.
- Drag válido observado: `Autoridade (-1,-2) → (0,-4)`.
- Preview exibiu confirmação explícita; commit registrou
  `lastInteraction=commit:authority`.
- Toast: `Topologia 3D atualizada no mapa canônico`.
- Undo habilitado após commit; Undo/Redo alteraram a mesma entidade e topologia.

## Lifecycle e recursos

- Um leak de contact-shadow foi encontrado (`7 → 8` texturas por rebuild) e corrigido.
- Dez alternâncias reais Undo/Redo permaneceram em `7` texturas antes do corte do
  ARM crítico; depois do corte, baseline atual é `6`.
- Calls permaneceram em `17`; triângulos alternaram deterministicamente entre
  `117.778` e `117.786` conforme a topologia.
- Canvas, controles, botões de confirmação e eventos de contexto agora têm handlers
  removíveis em `dispose()`.

## Acessibilidade e fallback

- A árvore acessível expõe `48` botões de célula, em ordem do mapa, com
  `aria-label`, `aria-pressed` e caixa de `82 × 44px`.
- Títulos de cluster permanecem decorativos (`aria-hidden=true`).
- `prefers-reduced-motion` e o hook `?qa=reduced-motion` desligam damping e
  registram `motion=reduced` no canvas. O gate 390×844 permaneceu sem overflow.
- Perda real de WebGL via `renderer.forceContextLoss()` em modo `?qa` resultou em:
  `context=lost`, modo `3d → 2d`, viewport 3D oculto, toggle 3D bloqueado e mapa 2D
  completo preservado.

## Transferência

- `three-view.bundle.js`: `618.542 bytes`; `131.170 bytes` Brotli medidos antes
  das últimas alterações pequenas (remedir no release final).
- Normal map externo crítico: aproximadamente `176 KB` Brotli.
- ARM externo foi retirado do caminho crítico; roughness agora é escalar e a
  fibra procedural mantém variação de superfície.
- O master ARM continua preservado para provenance e experimentação.

## Gates ainda abertos

- medição de frame median/p95 em hardware representativo por 20s de drag;
- Tab/Enter/Space e foco visível com tecnologia assistiva/browser real;
- 768×1024 e contraprova assistiva dedicada;
- 20 ciclos mount/unmount (a aplicação atual monta uma vez; requer harness);
- cold load/decode/shader compile;
- pacote wheel/sdist/standalone e validação final do release.

## Mobile visual e interação

- Em 390×844 e 320×720, a câmera usa `zoom=0.460`, DPR `1.00`, sem overflow.
- A composição mostra territórios em escala tátil e permite pan, em vez de
  reduzir os seis clusters a miniaturas; títulos fora do frustum são ocultados.
- Cada controle DOM de célula mede `82×44px`.
- Em 390×844 reduced motion, o drag de Autoridade abriu preview válido
  `(0,-4) → (0,-1)`; a folha de confirmação ocupou `x=14–376`, `y=588–694`,
  sem colidir com a viewport `390×844`.
- Cancelar fechou a folha e devolveu a peça sem commit canônico.
