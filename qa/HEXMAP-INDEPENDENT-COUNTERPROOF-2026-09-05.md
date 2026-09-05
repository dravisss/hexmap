---
title: "HexMap — contraprova independente pós-correção"
date: 2026-09-05
candidate_commit: d13103d9e1c6b889ff11fbeec8bb55703c803001
status: accepted-with-external-verification-gaps
---

# Contraprova independente — 2026-09-05

## Veredito

**ACCEPT após correção residual.** A contraprova tentou falsificar os claims funcionais, local-first, responsivos, visuais e de acessibilidade produzidos na auditoria anterior. Ela encontrou uma regressão funcional no primeiro gesto de um projeto vazio e uma lacuna de prova no harness; ambas foram corrigidas e transformadas em gates.

## Falha residual encontrada e resolvida

### P1 — CTA do projeto vazio criava um hexágono no lugar errado

O clique em “Adicionar conceito” ativava a ferramenta, mas continuava propagando até o handler do canvas. O mesmo clique criava imediatamente o primeiro hexágono sob o botão, contrariando a mensagem “Clique no canvas”. O CTA agora interrompe a propagação, remove a obstrução central, transfere foco ao canvas e espera uma segunda ação espacial explícita. O smoke prova tanto a ausência da criação prematura quanto a criação correta no clique seguinte.

## Lacuna de prova encontrada e resolvida

O smoke anterior usava uma origem opaca e não demonstrava persistência real em `localStorage` nem a recuperação após perda de contexto WebGL. A contraprova passou a servir o mesmo artefato em uma origem HTTPS determinística e controlada pelo harness.

## O que foi tentado

- reexecução integral do smoke contra os mesmos fluxos e viewports, agora partindo de um SHA conhecido;
- origem HTTPS determinística e controlada pelo harness para exercer storage como um navegador normal;
- persistência do modo 3D através de reload;
- fluxo vazio: CTA prepara o canvas sem criar item prematuro e o clique seguinte cria exatamente o primeiro hexágono;
- perda deliberada do contexto WebGL pelo gancho de QA;
- 20 ciclos completos de criar, renderizar e descartar o renderer 3D;
- telemetria de primeira renderização, p95 de render e triângulos com limites fail-closed no ambiente controlado;
- verificação de fallback para 2D, integridade dos 48 hexágonos, remoção do controle 3D indisponível e mensagem explicativa;
- nova inspeção visual do estado degradado.

## Resultado verificável

- `view_mode_persists_on_normal_origin: true`;
- `empty_project_cta_waits_for_canvas: true`;
- `empty_project_canvas_receives_focus: true`;
- `empty_project_first_hex_created: true`;
- `three_context_loss_hook_called: true`;
- `three_context_loss_falls_back_to_2d: true`;
- `three_context_loss_explained: true`;
- `three_lifecycle_cycles: 20`, com teto de 12 texturas e 16 geometrias por instância;
- primeira renderização abaixo de 1.500 ms e p95 de render abaixo de 100 ms no harness local;
- `errors: []`;
- os demais gates funcionais e responsivos permaneceram verdes.

Evidência estruturada: `previews/browser-report.json`.

Evidência visual: `previews/audit/3d-context-loss-fallback.png`.

Estado armado do projeto vazio: `previews/audit/empty-project-armed.png`.

## Limites honestos

Esta rodada ainda não substitui validação em Safari/iOS físico, leitor de tela real nem medição de cold load no hardware M1 mínimo. Esses itens continuam classificados como verificação externa, não como falhas aceitas silenciosamente.
