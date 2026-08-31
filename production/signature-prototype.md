# Signature prototype — movimento estrutural 3D

Status em 2026-08-31: **implementado e integrado**. O protótipo isolado vive em
`signature-prototype/`; a mesma assinatura foi incorporada ao adapter
`renderers/three-view.js`. Evidência técnica e visual está em `qa-report.md` e
`evidence/contraprova/`.

## Pergunta que o protótipo deve responder

Podemos mover uma célula entre clusters com 60/30 fps nos tiers alvo, mantendo
origem, destino, relações, acessibilidade e rollback compreensíveis, sem
reconstruir geometria pesada a cada pointermove?

## Escopo exato

- fixture real de 48 células / 6 clusters / 6 relações;
- assets representativos da célula e membrana escolhidas;
- estados rest, hover/focus, lift, drag válido, drag inválido, confirmação,
  commit e cancel;
- desktop 1440×900 e mobile 390×844;
- reduced motion e low quality;
- renderer 2D como fallback real;
- debug overlay com fps/frame time, calls, triangles, programs, textures e
  asset state.

Fora do protótipo: página inteira, onboarding, publicação final e todos os
drawers. Eles não podem ser usados para esconder uma falha na assinatura.

## Controles e evidência a registrar

- seleção por pointer, teclado e touch;
- cancel por `Escape`, botão, perda de foco e mudança de ferramenta;
- forward/reverse, reload, resize, orientation e hidden-tab resume;
- missing required texture, context loss e mount/unmount 20×;
- vídeo/capturas dos endpoints e midpoint;
- relatório de median/p95 frame time e memória antes/depois.

## Critérios de proceed

1. O usuário distingue origem, célula movida e destino sem depender de cor.
2. Nenhuma mutação ocorre antes de confirmar.
3. Cancel e undo restauram exatamente o mapa anterior.
4. Desktop passa o target e mobile passa o mínimo do performance budget.
5. Reduced motion preserva toda informação e ação.
6. Teardown retorna a contagem de recursos ao baseline esperado.

## Critérios de revise/reject

- membrana precisa de cloth simulation para parecer correta;
- triangulação/rebuild durante drag quebra o p95;
- câmera oculta slots ou relações essenciais;
- labels precisam virar textura ilegível;
- o efeito só funciona com bloom, DOF ou sombras caras;
- 2D e 3D produzem mutações diferentes.

## Veredito atual

`PASS para integração; release final ainda condicionado aos gates restantes`.
Origem, lift, destino, confirmação, cancelamento, commit canônico, undo/redo,
reduced motion, fallback 2D e teardown foram exercitados. A medição no host M4
Pro passa o budget, mas não substitui hardware M1/mobile físico; esses itens
continuam explicitamente abertos no relatório de QA.
