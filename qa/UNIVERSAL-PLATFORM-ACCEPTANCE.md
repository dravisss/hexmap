---
title: HexMap Universal Agent Platform — acceptance
date: 2026-08-29
version: 10.1.0
verdict: pass
baseline: dd65965f96e6db0ab381947a1efb323ba8164f97
---

# Universal Agent Platform acceptance

> [!SUCCESS]
> Marcos A, B e C passaram os gates integrados. O produto continua local-first,
> sem banco: Markdown/YAML é conteúdo canônico e `.hexmap/map.json` é estado visual.

## Marco A

- pacote wheel construído e instalado fora do repositório;
- `hexmap doctor` encontrou schemas e runtime empacotados;
- workspace criado, lido, sincronizado e exportado headlessly;
- quatro skills instaláveis descobriram runtime por PATH/`HEXMAP_HOME`;
- schemas versionados, códigos de erro, migrations e escrita atômica presentes.

## Marco B

- compositor determinístico testado com 300 células e 12 clusters;
- zero coordenadas duplicadas;
- dez presets preservaram a semântica;
- LOD `overview`, `medium` e `detail` integrado ao renderer;
- mapa arbitrário de 48 células renderizado com preset `research`;
- screenshots desktop, tablet e mobile geradas;
- console, page errors e respostas HTTP inválidas: zero;
- auditoria reproduzível: `PASS`.

Evidência: [[universal-platform/report.json]], [[universal-platform/preview.html]]
e [[universal-platform/screenshots]].

## Marco C

- MCP stdio inicializou no protocolo `2024-11-05`;
- nove tools descobertas;
- chamada real `inspect_project` passou;
- Codex, Claude Code, Hermes, OpenCode e Gemini CLI encontrados nesta máquina;
- configuração genérica e fragmento Hermes não contêm paths de usuário/profile.

Evidência: [[../harnesses/certification.json]].

## Gates finais

- JavaScript: PASS
- Python: PASS
- Node tests: 21/21 PASS
- Platform tests: 6/6 PASS
- schemas/audits: PASS
- skills/wrappers: PASS
- instalação limpa: PASS
- MCP/harness protocol: PASS
- browser smoke: PASS
- standalone build: PASS
- workspace fixtures: PASS

## Limite honesto

A certificação comprova descoberta do executável e conformidade das interfaces
CLI/MCP/skills. Ela não promete que modelos diferentes tomarão decisões
editoriais idênticas; a skill de auditoria e os artefatos visuais existem para
controlar precisamente essa variância.
