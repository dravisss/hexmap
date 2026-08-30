# Performance, responsive e accessibility budget

Status: budget de projeto com baseline parcial medido; ver `qa-report.md`.

## Tiers de hardware

| Tier | Representante | Objetivo |
| --- | --- | --- |
| target desktop | MacBook Air M1 ou notebook integrado equivalente, Chromium/Safari atuais | 60 fps durante assinatura |
| minimum desktop | GPU integrada compatível com WebGL2, 8 GB RAM | 30 fps utilizáveis |
| target mobile | iPhone 13 / Android médio recente | 45–60 fps |
| minimum mobile | iPhone 11, Safari 17+ | 30 fps, low tier |
| fallback | WebGL/context/asset ausente | renderer 2D completo |

Hardware equivalente precisa ser registrado no relatório; nomear um tier não
substitui medição.

## Budgets de frame

| Cenário | median | p95 | long task |
| --- | ---: | ---: | ---: |
| desktop target, drag assinatura | `≤16.7 ms` | `≤22 ms` | nenhum `>50 ms` durante interação |
| mobile target | `≤22 ms` | `≤28 ms` | nenhum `>50 ms` durante interação |
| tier mínimo | `≤28 ms` | `≤33 ms` | no máx. um no load, nunca no drag |

Medir depois do warm-up, ciclo forward/reverse completo e pelo menos 20 s de
drag/câmera. Registrar scripting versus render pressure.

## Budgets de renderer

| Métrica | 48 células | 300 células | 1.000 células / low |
| --- | ---: | ---: | ---: |
| draw calls rest | `≤28` | `≤38` | `≤55` |
| draw calls signature | `≤36` | `≤48` | `≤65` |
| triangles | `≤120k` | `≤400k` | `≤900k` |
| programs | `≤14` | `≤16` | `≤16` |
| textures | `≤12` | `≤12` | `≤8` |
| GPU texture estimate | `≤32 MiB mobile / ≤56 MiB desktop` | igual | `≤28 MiB` |

## DPR e sombras

| Tier | DPR cap | Shadow |
| --- | ---: | --- |
| full desktop | `1.5` | 1024, update-on-change |
| balanced | `1.25` | 512, update-on-change |
| mobile/low | `1.0–1.25` | cue procedural, sem shadow map dinâmica |

Canvas resize usa CSS size + DPR cap. Mobile nunca herda DPR desktop.

## Transferência e decode

| Grupo | Crítico | Total |
| --- | ---: | ---: |
| JS/CSS adicional 3D (brotli) | `≤350 KiB` | `≤450 KiB` |
| texturas/material | `≤700 KiB` | `≤1.2 MiB` |
| environment | `0` no first paint 2D | `≤1.4 MiB` |
| 3D total | `≤1.1 MiB` ao ativar | `≤3.2 MiB` |

O 2D e o conteúdo semântico devem pintar antes do download 3D. Registrar cold
load, decode, shader compile e warm frame separadamente.

## Render scheduler

- rest state: zero RAF contínuo;
- invalidar em resize, camera change, selection, map snapshot, asset ready e
  quality change;
- RAF transitório apenas durante damping/transition/drag;
- clamp de delta após tab suspension;
- pausar em `document.hidden` e quando a view estiver offscreen;
- shader warm-up antes da troca 2D → 3D.

## Quality governor e cortes ordenados

Ao exceder p95 por uma janela controlada:

1. DPR;
2. shadow map/update;
3. normal map e transparência da membrana;
4. environment/reflection detail;
5. quantidade de contornos e labels;
6. bevel/detail geométrico;
7. trocar para 2D se o mínimo não for sustentável.

Nunca cortar setas, indicação de origem/destino, foco, legenda do campo ou
controles acessíveis.

## Responsive

- keyframes: 1440×900 e 390×844;
- viewports de regressão atuais continuam: 320×720, 375×812, 768×1024,
  1440×900;
- mobile usa câmera, density e safe zones próprias;
- drawer vira bottom sheet e `fit()` desconta sua área;
- browser zoom/reflow a 200% deve manter controles e leitura, mesmo que a view
  troque para planta/2D.

## Acessibilidade

- história/conteúdo completo sem canvas;
- botões DOM sincronizados para células e ações significativas;
- foco visível, ordem estável, target touch `≥44×44 CSS px`;
- seleção não depende só de cor;
- reduced motion remove spring, blur, stagger e damping;
- contraste de UI segue o contrato atual; materiais 3D precisam de teste por
  luminância, não apenas screenshot;
- poster/2D composto para WebGL, context ou required asset failure.

## Lifecycle gate

Após 20 ciclos mount/unmount e 10 alternâncias 2D/3D:

- RAF, observers e listeners ativos voltam ao baseline;
- geometries, textures e programs estabilizam em `renderer.info`;
- heap retorna a uma faixa estável depois de GC observável;
- nenhum load tardio volta a anexar recurso retired;
- contexto perdido/restaurado não duplica cena ou comandos.

## Release gate

Falha fechada se qualquer item estiver ausente: hardware representativo,
median/p95, desktop/mobile, reduced motion, teclado/touch, context/asset
failure, cold load, forward/reverse e lifecycle. Lighthouse e screenshot não
substituem esses testes.
