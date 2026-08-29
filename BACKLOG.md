---
title: HexaMap Studio Backlog
status: active
updated: 2026-08-29
---

# Backlog

## Posicionamento preferencial do título de cluster

- Prioridade: P2
- Estado: backlog
- Contexto: o posicionamento automático evita colisões, mas pode colocar um título abaixo do cluster mesmo quando existe espaço útil acima. O caso observado foi o cluster “Governança” no mapa de demonstração.
- Regra desejada: usar a posição superior como preferência estável. Só posicionar abaixo ou nas laterais quando uma colisão real com hexágonos, relações, outros títulos ou limites visíveis tornar a posição superior inviável.
- Critérios de aceite:
  - “Governança” permanece com o título acima no arranjo demonstrado.
  - pequenos movimentos do cluster não fazem o título alternar entre cima e baixo.
  - o fallback continua evitando sobreposição com nós, relações e outros títulos.
  - testes cobrem preferência superior, colisão superior e estabilidade após pequenos deslocamentos.

