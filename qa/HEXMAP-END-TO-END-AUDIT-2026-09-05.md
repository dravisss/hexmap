---
title: "HexMap — auditoria funcional, UI e UX de ponta a ponta"
date: 2026-09-05
baseline_commit: bb283468bcf82dc1b57400404c9f94bd404746d3
candidate: working-tree
status: accepted-with-external-verification-gaps
---

# Auditoria de ponta a ponta — 2026-09-05

## Veredito

**ACCEPT para a candidata local.** A rodada começou tentando rejeitar a `main` real e encontrou regressões funcionais e de UX que os gates anteriores não cobriam. Todas as falhas reproduzíveis desta rodada foram corrigidas e convertidas em asserts do smoke. Não restou P0 ou P1 reproduzível nos estados exercitados.

## Candidato e método

- Git root: `/Users/Ravi/Documents/2ndBrain/10 Projetos/🌿 Cultivo/HexMap`;
- baseline imutável: `bb283468bcf82dc1b57400404c9f94bd404746d3`;
- produto auditado: `main`, que já contém a visualização 3D integrada e os reparos posteriores;
- prévia isolada: porta `8131`;
- inspeção manual no navegador interno do Codex e contraprova automatizada no harness Chromium existente do projeto;
- viewports: `320×720`, `375×812`, `390×844`, `768×1024`, `920×820`, `1280×720` e `1440×900`;
- estados: onboarding rolável, overview 2D, drawer 2D, overview 3D, drawer 3D desktop/intermediário/mobile, busca, ajuda, tabs, overflow mobile e apresentação.

## Falhas encontradas e resolvidas

### P1 — ordem de Tab invertia a hierarquia

O canvas vinha antes do header no DOM, fazendo teclado e tecnologia assistiva atravessarem até 48 hexágonos antes dos comandos globais. O header agora precede o canvas sem alterar a composição visual. O smoke valida a ordem estrutural.

### P1 — drawer sem contrato de foco

Abrir um item por teclado mantinha o foco no canvas atrás do painel; fechar não devolvia o usuário ao item de origem. O drawer agora recebe foco quando aberto por teclado, fecha com `Esc` e devolve foco ao hexágono, cluster, relação, anotação ou comando que o abriu. A modalidade de entrada é preservada para não desenhar foco artificial após cliques de ponteiro.

### P1 — busca e configurações inacessíveis no mobile

Ambas eram escondidas pelo breakpoint de `600 px`, mas não apareciam no overflow. Isso contradizia a própria instrução mobile “Use Buscar”. As duas ações foram incorporadas ao overflow rolável e seus fluxos reais passaram ao smoke.

### P1 — contexto espacial destruído pelo drawer

No 2D, o deslocamento fixo era menor que a área obstruída; no 3D, o drawer cobria a seleção. A compensação 2D agora deriva da largura real do painel. Em desktop largo, a viewport 3D reserva uma faixa real para o drawer. Em larguras intermediárias, o canvas permanece integral e o drawer muda para o lado oposto ao elemento acionado. Os cenários usam itens nos extremos do mapa e falham se a seleção ficar sob o painel.

### P1 — `Esc` não fechava a busca

O atalho limpava outros estados, mas deixava o painel de busca aberto. A prioridade de `Esc` agora fecha, em ordem, busca, ajuda, overflow, apresentação e drawer, com retorno de foco quando o fluxo começou no teclado.

### P2 — tabs sem navegação composta

As tabs declaravam ARIA, mas não implementavam roving tabindex, `aria-controls`, tabpanel ou setas. O contrato agora inclui `ArrowLeft/Right/Up/Down`, `Home` e `End`, com painel associado e foco estável após rerender.

### P2 — onboarding escondia a saída em telas baixas

O cartão rolava, mas a decisão inferior desaparecia sem sinalização. O rodapé tornou-se sticky e opaco, mantendo “Continuar com a demonstração” visível sem misturar o conteúdo que rola por baixo.

### P2 — dica permanente e título instável

A dica superior agora se aposenta após uso real e reaparece apenas quando uma ferramenta muda. A estimativa de largura dos títulos de cluster deixou de fabricar colisões; “Governança” permanece acima no arranjo demonstrado.

### P2 — captura oficial quebrada no macOS

`screenshot.py` apontava exclusivamente para `/usr/bin/chromium`. A resolução agora procura Chromium Linux, Google Chrome macOS, Chromium macOS e, na ausência deles, permite o executável gerenciado pelo Playwright.

## Evidência visual atual

- `previews/audit/onboarding.png`
- `previews/audit/viewport-320.png`
- `previews/audit/viewport-768.png`
- `previews/audit/viewport-1440.png`
- `previews/audit/2d-drawer-context.png`
- `previews/audit/3d-drawer-context.png`
- `previews/audit/3d-intermediate-drawer-920.png`
- `previews/audit/3d-mobile-390.png`
- `previews/audit/3d-mobile-drawer-390.png`
- `previews/audit/mobile-overflow-390.png`
- `previews/audit/3d-context-loss-fallback.png`

## Gates

- `npm test`: 30/30;
- `npm run smoke`: fluxo completo, console limpo e novos asserts de regressão;
- `npm run validate`: estrutura, sintaxe, Python, schema, skills, instalação, MCP, build inline, navegador, local-first e release;
- `screenshot.py`: executado com sucesso no macOS após o reparo;
- `previews/browser-report.json`: evidência estruturada da rodada.
- contraprova posterior em origem HTTPS controlada: persistência do modo 3D e fallback 2D após perda deliberada de WebGL.

## Limites externos, não tratados como falsos positivos

Continuam exigindo ambiente externo específico: Safari/iOS físico, leitor de tela real, cold load de rede e performance equivalente no hardware M1 mínimo. Esses itens não são apresentados como validados pela execução local atual.
