---
title: HexaMap Studio 10.1.0 Release Evidence
date: 2026-08-29
candidate: 41aada3b9c4e0ec8e9beb4e42595839f2f818629
verdict: PASS
---

# Evidência de release 10.1.0

## Gates executados

- `HEXMAP_RUN_BROWSER=1 python3 validate_package.py` — PASS.
  - 24 testes JavaScript.
  - 16 testes Python de plataforma, migração, publicação e segurança.
  - schemas, skills, paths harness-agnostic e fixtures local-first.
  - instalação limpa do wheel, `doctor`, render e certificação MCP.
  - Codex, Claude Code, Hermes, OpenCode e Gemini CLI detectados; protocolo PASS.
  - browser smoke funcional e responsivo; `errors: []`.
- `python3 tests/benchmarks/benchmark_platform.py` — PASS.
  - 300 células: 1.791 ms compose + 2.571 ms render.
  - 1000 células: 5.572 ms compose + 7.388 ms render.
- `SOURCE_DATE_EPOCH=0 python3 scripts/build_release.py --clean` — PASS em
  virtualenv limpo com `build==1.6.0`.
- `python3 scripts/check_release.py` — PASS para wheel, sdist, standalone e
  manifesto SHA-256.
- O build foi repetido com o mesmo `SOURCE_DATE_EPOCH`; os checksums foram
  byte a byte idênticos.

## Artefatos locais

Os arquivos ficam em `dist/` (ignorado pelo Git) para publicação manual:

```text
c03ecc8ace6db46588039f02346b5dd268ffacb643e1364c1672c28ac2fafb38  hexmap-studio-10.1.0-standalone.zip
b5cfc7926adacbc56b1a8a32e85598f968e2098291cc6dc880c91e42cdf1169b  hexmap_studio-10.1.0-py3-none-any.whl
1ca63f073d8a4b4a22f88f91044a2858786f3b5c1df7e8512772d56bd6f9aa45  hexmap_studio-10.1.0.tar.gz
```

Nenhum upload, tag remota ou publicação externa foi feito: a política do
projeto exige aprovação humana para a distribuição pública.

