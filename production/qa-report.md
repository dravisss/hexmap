# HexMap 3D — relatório de QA do candidato integrado

Data: 2026-08-31  
Worktree: `main` (integração local de `codex/hexmap-3d-product`)  
Status: contraprova visual desktop aceita; gates automatizados, runtime local e artefatos de release aprovados. Hardware mínimo, AT/browser real e cold load continuam abertos.

## Estado da integração

- A camada universal da `main` foi preservada e o renderer Three.js foi incorporado
  como visualização irmã, com fallback 2D e o mesmo mapa canônico.
- A validação pós-integração confirmou toggle 2D↔3D, `48` labels, `6` clusters,
  seleção no canvas e arraste de cluster sem erros de console.
- O refinamento visual mobile permanece deliberadamente fora deste merge, conforme
  prioridade do produto: o gate principal deste candidato é desktop.

## Desktop visual — 1440 × 900

- Renderer: Three.js r185, câmera ortográfica, DPR observado `1.00` (cap `1.50`).
- O zoom-out editorial tem piso `0.58`: no limite, `48/48` labels de célula
  permanecem visíveis, em uma única linha e sem overflow. O fitting usa a
  largura real de cada título e reduz a tipografia até caber; não há LOD que
  apague texto nem quebra/hifenização dentro da face do hexágono.
- Cena rest no checkpoint `2585aeb…`: `17` draw calls, `118.650`
  triângulos e `8` texturas.
- Safe zone: label superior de Tecnologia em `155px`; faixa de instrução termina em `119px`.
- Sem erro de renderer observado.
- Construção visual: base + capa insetada, bevel arredondado, fibra procedural,
  normal map CC0, inlays, contact shadow, membranas suavizadas e fios dirigidos.

## Medição temporal — hardware atual

- Host: MacBook Pro `Mac16,8`, Apple M4 Pro, 48 GB. É mais forte que o target
  MacBook Air M1; portanto, esta medição não prova o tier mínimo.
- 20 ciclos contínuos de drag/cancel de Autoridade, `78` amostras de render.
- Render CPU: median `1.00ms`, p95 `1.80ms`.
- RAF latency p95: `18.60ms`.
- Medição histórica do estado de assinatura naquele ciclo: `19` draw calls,
  `117.778` triângulos e `6` texturas; deve ser repetida no checkpoint final,
  que adicionou roughness/fibra e inlay geométrico.
- Texturas e geometria permaneceram estáveis durante todo o ciclo.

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
- Dez alternâncias reais Undo/Redo permaneceram em `7` texturas antes do corte
  do ARM crítico. O baseline do checkpoint atual é `8` porque inclui fibra e
  roughness procedurais além do normal map; repetir o ciclo final continua gate.
- Calls permaneceram em `17`; triângulos alternaram deterministicamente entre
  `117.778` e `117.786` conforme a topologia.
- Canvas, controles, botões de confirmação e eventos de contexto agora têm handlers
  removíveis em `dispose()`.
- Dez alternâncias 2D/3D mantiveram `48` labels/roles, `6` texturas e `17` calls.
- Harness isolado executou `20` mounts/unmounts reais: pico `6` texturas e `10`
  geometrias por instância, status `passed`.
- Repetição no checkpoint `393e9b95…`, já com fibra, roughness e inlay atuais:
  `20` ciclos, pico `8` texturas e `11` geometrias, status `passed`, console limpo.
- O primeiro harness encontrou erro de blending no contact shadow; o material foi
  corrigido com alpha premultiplicado. A repetição em aba limpa terminou com zero
  erros de console para a URL do gate.

## Acessibilidade e fallback

- A árvore acessível expõe `48` botões de célula, em ordem do mapa, com
  `aria-label`, `aria-pressed` e caixa de `82 × 44px`.
- Títulos de cluster permanecem decorativos (`aria-hidden=true`).
- Gate assistivo no artefato inline: `48` botões encontrados; Enter em Autoridade
  abriu o drawer e mudou `aria-pressed=true`; Space em Transparência transferiu
  foco/seleção e restaurou Autoridade para `false`.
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

- medição equivalente no target M1 e tier mínimo;
- Tab/Enter/Space e foco visível com tecnologia assistiva/browser real;
- cold load/decode/shader compile;
- teste em hardware target M1/tier mínimo e Safari/iOS físico.

## Mobile visual e interação

- No candidato pós-`393e9b95…`, a resolução editorial de labels foi medida por
  caixas DOM em 390×844 e 1440×900: zero colisões relação–relação,
  relação–célula, relação–título ou título–célula e zero overflow. Labels de relação no mobile
  usam piso de `9px`, cápsula de `17.89px` de altura e deslocamento limitado ao
  redor do anchor quando o midpoint conflita com outro conteúdo.

- No checkpoint `2585aeb08653dbe0dc3dd66f21bb106af26f56ff`, 390×844 usa
  composição autoral 2×3, `zoom=0.521` e DPR `1.00`.
- Os 6 clusters, 6 relações e 48 labels ficam dentro do viewport; zero overflow
  de texto e zero colisão entre títulos de cluster na medição DOM.
- Resize mobile→desktop→mobile sem reload recompõe slots/câmera e retorna a
  zero elementos fora do viewport.
- O inspector vira bottom sheet `374×574px`, mantém as quatro tabs visíveis e
  não produz overflow horizontal.
- Cada controle DOM de célula mede `82×44px`.
- Em 390×844 reduced motion, o drag de Autoridade abriu preview válido
  `(0,-4) → (0,-1)`; a folha de confirmação ocupou `x=14–376`, `y=588–694`,
  sem colidir com a viewport `390×844`.
- Cancelar fechou a folha e devolveu a peça sem commit canônico.
- Em 768×1024, os seis clusters, títulos e células permaneceram dentro da
  viewport, sem overflow. O artefato inline aplicou labels de `48×44px`, corpo
  `7.5px`, preservando todos os 48 conceitos sem colisão material entre peças.

## Artefatos de release

- `uv build --out-dir dist` gerou wheel e sdist sem instalação global.
- O builder determinístico gerou `hexmap-studio-10.2.0-standalone.zip`.
- `scripts/check_release.py` aprovou wheel, sdist, standalone e `SHA256SUMS.txt`.
- O standalone contém `index.html`, `preview-inline.html`, bundle Three.js,
  texturas licenciadas e `standalone-manifest.json`.
- O wheel foi instalado com dependências reais em venv descartável Python 3.13;
  `hexmap --help` executou com sucesso e o ambiente temporário foi removido.
