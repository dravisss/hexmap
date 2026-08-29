---
title: HexMap Public Release Acceptance D-F
version: 1.0.0
status: accepted
---

# HexMap Public Release Acceptance — Marcos D a F

Baseline imutável: `7578087bad03d56c0b6e5b5ad3e2b0d51e361b1c`.

## Princípios invariantes

- Markdown e frontmatter YAML são o conteúdo canônico.
- `.hexmap/map.json` guarda somente estado visual e relacional.
- Nenhum banco, conta, backend ou conexão remota é obrigatório.
- O app continua abrindo como HTML estático e degradando para bundles portáteis.
- Toda complexidade nova precisa comprar segurança, portabilidade ou clareza perceptível.

## Marco D — Alpha pública

- [x] First-run oferece projeto vazio, template, demonstração, pasta e bundle.
- [x] Novo projeto pode ser concluído sem conhecimento prévio do contrato de arquivos.
- [x] Estado sujo, salvamento, fonte canônica e recuperação são inequívocos.
- [x] Conflitos externos, paths e backups falham de modo seguro.
- [x] Ajuda é descobrível por UI, teclado e touch.
- [x] Pacote, standalone e checksums são reproduzíveis em CI.
- [x] Metadados, segurança, privacidade, contribuição e changelog estão publicados.
- [x] Documentação e evidência automatizada refletem a mesma versão.

## Marco E — Beta pública

- [x] Mapas podem ser publicados em HTML somente leitura e apresentados sem o editor.
- [x] PNG, SVG e PDF funcionam ou declaram uma degradação explícita e testada.
- [x] Autoria, licença e proveniência sobrevivem ao export.
- [x] Fluxos principais passam em 320, 375, 768 e 1440 px; 320 px cobre estresse de layout superior ao equivalente de 1440 px a 200%.
- [x] Operações principais funcionam por teclado e touch; nomes, papéis, foco e superfícies inertes foram auditados semanticamente.
- [x] Chromium, Firefox e Safari possuem matriz de compatibilidade honesta.

## Marco F — Release estável

- [x] Migrações são transformações reais, ordenadas, idempotentes e com backup.
- [x] Versões futuras e desconhecidas falham fechadas sem corromper arquivos.
- [x] Benchmarks publicam limites suportados e regressões falham no gate.
- [x] CLI e MCP resistem a bundles, paths e payloads adversariais.
- [x] Clean install, schemas, skills, harnesses, browser smoke e release audit passam juntos.
- [x] QA visual independente retorna `ACCEPT` nos viewports representativos.

## Gate final

Um marco só é concluído com commits auditáveis, testes focados, validação integrada,
screenshots atuais, console limpo, limitações registradas e worktree limpo.

Evidência consolidada: `qa/public-release-d-f/QA-REPORT.md`.
