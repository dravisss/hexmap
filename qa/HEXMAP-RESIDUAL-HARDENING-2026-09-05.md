---
title: "HexMap — endurecimento residual de responsividade, acessibilidade e recovery"
date: 2026-09-05
baseline_commit: 519e9f9e224a537fa938ebd7276b314fe1a5e071
candidate_commit: bc6ec7bfcc0838146d52c01f77b282537826b999
status: accepted-with-external-verification-gaps
---

# Endurecimento residual — 2026-09-05

## Veredito

**ACCEPT para a candidata local `bc6ec7b`.** A rodada tentou rejeitar os estados extremos que ainda não estavam cobertos e encontrou quatro falhas reproduzíveis: colisão do chrome entre `601–640 px`, overview 2D cortado em telas baixas, 3D ilegível em `844×390` e semântica incompleta de controles dinâmicos. As quatro foram corrigidas e transformadas em gates fail-closed. O fluxo de recuperação também passou de inferência por código para restauração e descarte reais em uma origem HTTPS controlada.

## Falhas encontradas e resolvidas

### P1 — chrome colidia na faixa intermediária

Em `601×700` e `640×700`, os grupos do cabeçalho se sobrepunham embora o contêiner externo ainda coubesse no viewport. O breakpoint compacto agora cobre até `680 px`; o gate mede os filhos visíveis, não apenas a caixa pai. `700×700` permanece como overview sem colisão.

### P1 — overview era uma promessa falsa em telas baixas

O piso de zoom mantinha partes do mapa fora da área útil em `844×390`. O 2D e o 3D agora adotam um modo focal autoral nesses estados: um território completo fica legível entre o chrome e a barra de status. No 3D, rótulos fora do território focal saem também da ordem de navegação assistiva.

### P1 — foco 3D não tinha caminho de navegação

Com apenas um território legível, a Busca precisava reenquadrar a cena. O fluxo real agora seleciona um resultado, centraliza seu território 3D e preserva esse foco depois de fechar o drawer. A contraprova reenquadra de `work` para `tech` ao buscar `Vigilância`.

### P2 — estado visual e estado acessível divergiam

Ferramentas agora mantêm `aria-pressed`; Projeto, Busca, Configurações e Ajuda expõem `aria-controls` e `aria-expanded`; o drawer recebe nome contextual; a região de recovery tem nome estável; e mensagens vivas não englobam botões interativos inteiros.

### P2 — ajuda podia escapar do viewport curto

Em `320×568`, a ajuda agora permanece dentro do viewport, conserva o fechamento visível e rola o conteúdo excedente.

## Recovery exercitado de ponta a ponta

- candidato de sessão diferente do mapa persistido abre uma região de recuperação nomeada;
- `Restaurar` aplica título e conteúdo do candidato, persiste o resultado no `localStorage` e remove a cópia transitória;
- `Descartar` preserva o mapa corrente e remove apenas o candidato de recuperação;
- o banner permanece inteiramente visível em `320×568`.

## Gates executados

- `npm run smoke`: PASS, `errors: []`;
- matriz 2D: `320×720`, `375×812`, `601×700`, `640×700`, `680×700`, `700×700`, `768×1024`, `844×390`, `1440×900`;
- matriz 3D: desktop largo, `920×820`, `390×844` e modo focal `844×390` com Busca reenquadrando o território;
- `npm test`: 30/30;
- `npm run validate`: PASS, incluindo 21/21 testes Python, schema, instalação limpa, MCP, build inline, browser smoke e fixtures local-first;
- ciclo 3D: 20/20, pico de 8 texturas e 11 geometrias;
- performance controlada: primeira renderização `265.2 ms`, p95 `23.3 ms`, `118634` triângulos;
- perda deliberada de contexto WebGL: fallback 2D completo e explicado;
- inspeção do preview vivo no navegador interno confirmou toggles e disclosures no accessibility tree.

## Evidência atual

- `previews/browser-report.json`;
- `previews/audit/viewport-601x700.png`;
- `previews/audit/viewport-680x700.png`;
- `previews/audit/viewport-700x700.png`;
- `previews/audit/viewport-844x390.png`;
- `previews/audit/help-mobile-short-320x568.png`;
- `previews/audit/recovery-banner-320x568.png`;
- `previews/audit/3d-short-landscape-844x390.png`;
- `previews/audit/3d-short-landscape-search-844x390.png`;
- `previews/audit/3d-context-loss-fallback.png`.

## Limites honestos

Esta aceitação não substitui Safari/iOS físico, leitor de tela real nem cold load no hardware M1 mínimo. Esses pontos continuam como verificação externa; não há P0 ou P1 local reproduzível remanescente nos estados exercitados.

