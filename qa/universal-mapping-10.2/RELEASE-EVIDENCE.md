---
title: HexaMap Studio 10.2.0 Universal Mapping Release Evidence
date: 2026-08-29
status: accepted
---

# Evidência de release 10.2.0

## Gates executados

- `python3 validate_package.py`: PASS;
- JavaScript: 30/30 testes;
- Python e segurança de release: 19/19 testes;
- schema, migração, CLI, MCP, quatro skills e cinco harnesses: PASS;
- instalação limpa do wheel e render pelo pacote instalado: PASS;
- browser smoke em 320, 375, 768 e 1440 px: PASS, zero erros de console;
- publicação HTML/SVG autocontida: PASS;
- build inline: PASS;
- duas builds com `SOURCE_DATE_EPOCH=0`: manifestos SHA-256 idênticos;
- `scripts/check_release.py`: PASS.

## Evidência visual

- `previews/audit/onboarding.png`;
- `previews/audit/mosaic-path.png`;
- `previews/axes.png`;
- `previews/audit/presentation-tablet.png`;
- `previews/audit/viewport-1440.png`;
- `previews/browser-report.json`.

## Artefatos locais

```text
79fc6fc88a5575e92bcd47c771c970c04d2a3c8185720610834767e475b9d2eb  hexmap-studio-10.2.0-standalone.zip
a052ac236ed657e864f821388ab569dad7849730a65681bdc23e7d1ed309e15d  hexmap_studio-10.2.0-py3-none-any.whl
1e1be09ec54a7f9b3b9c32926e3a4a9b6e5472fc00742c5445d13fbd6ba14882  hexmap_studio-10.2.0.tar.gz
```

Os artefatos foram construídos localmente; nada foi enviado para PyPI, GitHub
Releases ou outro serviço.

## Limites deliberados

- sem banco, conta, backend, sync cloud ou plugins;
- leitores de tela usam drawer e busca como alternativa à manipulação espacial;
- relações `edge` cobrem vizinhos diretos; pathfinding multi-segmento permanece fora do núcleo;
- colaboração e merge continuam delegados ao filesystem e ao Git.
