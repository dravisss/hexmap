---
title: "HexaMap Studio V10 — Evidência de entrega local-first"
date: 2026-08-29
status: accept-with-known-gaps
tags:
  - hexmap
  - qa
  - local-first
---

# HexaMap Studio V10 — Evidência de entrega local-first

> [!SUCCESS] Veredito funcional
> **ACCEPT WITH KNOWN GAPS** para uso local-first experimental. Pasta, Markdown/YAML, bundle, busca e round-trip estão implementados e cobertos. Não é ainda um release final para dados insubstituíveis por causa dos limites de YAML avançado e reconciliação externa manual.

## Evidência automática

- 17 testes unitários e de integração;
- package validation completa;
- schema e auditorias estruturais sem erros;
- browser smoke cobrindo 48 entidades e operações históricas;
- importação de bundle com duas notas Markdown;
- exportação de bundle contendo Markdown;
- busca retornando exatamente “Autonomia”;
- console browser vazio.

## Evidência visual

- `screenshots/09-workspace-panel-1440x900.png` — painel de projeto;
- `screenshots/10-search-filter-1440x900.png` — busca e redução de contexto;
- `screenshots/11-mobile-focused-390x844.png` — território legível no mobile;
- `screenshots/12-mobile-workspace-390x844.png` — workspace sem overflow horizontal.

## Contraprova

- o manifest produzido não contém corpos Markdown;
- propriedades YAML não reconhecidas reaparecem depois do round-trip;
- IDs duplicados geram diagnóstico;
- bundle inválido é rejeitado;
- releitura é bloqueada quando existem alterações locais não gravadas;
- salvar workspace não remove arquivos físicos.

## Gaps aceitos

1. Não há file watcher; a releitura é explícita.
2. Comentários e recursos YAML avançados não são preservados.
3. Acesso direto a pasta depende do File System Access API; bundle é o fallback.
4. A escolha de diretório não pode ser automatizada no QA porque exige gesto e permissão do usuário.
5. O desktop ainda merece uma segunda rodada de direção visual para resolver densidade e protagonismo das relações.

