---
title: QA visual e de aceitação pública D-F
candidate: 41aada3b9c4e0ec8e9beb4e42595839f2f818629
date: 2026-08-29
verdict: ACCEPT
---

# QA visual e de aceitação pública — Marcos D a F

## Veredito

`ACCEPT` para o candidato `41aada3b9c4e0ec8e9beb4e42595839f2f818629`.
A build integrada preserva o modelo local-first sem banco, apresenta uma entrada
compreensível para novos usuários e não contém bloqueador visual conhecido nos
viewports auditados.

## Contraprova visual

Foram exercitados onboarding, template, projeto Markdown, mapa de demonstração,
menu de overflow, ajuda por teclado e modo apresentação em desktop, tablet e
mobile. Evidências automatizadas atuais:

- `previews/audit/viewport-320.png`
- `previews/audit/viewport-375.png`
- `previews/audit/viewport-768.png`
- `previews/audit/viewport-1440.png`
- `previews/audit/presentation-tablet.png`

Evidências manuais adicionais, incluindo onboarding e projeto local-first, estão
em `qa/public-release-d-f/screenshots/`. Capturas anteriores às correções foram
preservadas em `qa/public-release-d-f/before-fix/` para tornar o reparo auditável.

## Bloqueadores encontrados e corrigidos

1. Em 375 px, a topbar era deslocada meia largura para fora da tela porque o
   breakpoint redefinia `left` sem remover `translateX(-50%)`.
2. O drawer fechado continuava parcialmente exposto à árvore de acessibilidade;
   agora usa `hidden`, `inert` e `aria-hidden` de forma coerente.
3. Entre 601 e 1100 px, apresentação/importação/exportação ficavam escondidas
   sem overflow descobrível; o menu “Mais ações” agora aparece no tablet.
4. A apresentação ainda exibia dica, status e overflow do editor; o chrome foi
   removido, mantendo somente identidade e saída explícita.
5. Clusters unitários exibiam “1 hexágonos”; a pluralização foi corrigida.

## Evidência funcional e semântica

- `previews/browser-report.json` registra zero erros de console/page, topbar
  contida nos quatro viewports, ajuda com foco via `?`, drawer fechado invisível,
  overflow tablet acessível e apresentação `read-only` limpa.
- `browser_smoke.py` transforma esses pontos em asserts de release.
- `validate_package.py` exige as imagens responsivas e os asserts no gate único.
- A matriz de browsers e os limites não automatizados são declarados em
  `docs/BROWSER-COMPATIBILITY.md` e `contracts/LIMITS.md`.

## Risco residual aceito

- Firefox/Safari e VoiceOver/NVDA não são certificados pelo CI Chromium; o
  suporte e o fallback portátil são documentados sem alegar cobertura inexistente.
- A preferência do título do cluster acima do contorno ainda possui um caso
  visual imperfeito (“Governança”). É P2 não bloqueante e está especificado em
  `docs/history/RESOLVED-BACKLOG-2026-09-05.md`; não afeta leitura, dados,
  edição, exportação ou segurança.
