---
title: HexMap Public Release Acceptance D-F
version: 1.0.0
status: active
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

- [ ] First-run oferece projeto vazio, template, demonstração, pasta e bundle.
- [ ] Novo projeto pode ser concluído sem conhecimento prévio do contrato de arquivos.
- [ ] Estado sujo, salvamento, fonte canônica e recuperação são inequívocos.
- [ ] Conflitos externos, paths e backups falham de modo seguro.
- [ ] Ajuda é descobrível por UI, teclado e touch.
- [ ] Pacote, standalone e checksums são reproduzíveis em CI.
- [ ] Metadados, segurança, privacidade, contribuição e changelog estão publicados.
- [ ] Documentação e evidência automatizada refletem a mesma versão.

## Marco E — Beta pública

- [ ] Mapas podem ser publicados em HTML somente leitura e apresentados sem o editor.
- [ ] PNG, SVG e PDF funcionam ou declaram uma degradação explícita e testada.
- [ ] Autoria, licença e proveniência sobrevivem ao export.
- [ ] Fluxos principais passam em 320, 375, 768 e 1440 px e zoom de navegador a 200%.
- [ ] Operações principais funcionam por teclado, touch e leitor de tela auditado.
- [ ] Chromium, Firefox e Safari possuem matriz de compatibilidade honesta.

## Marco F — Release estável

- [ ] Migrações são transformações reais, ordenadas, idempotentes e com backup.
- [ ] Versões futuras e desconhecidas falham fechadas sem corromper arquivos.
- [ ] Benchmarks publicam limites suportados e regressões falham no gate.
- [ ] CLI e MCP resistem a bundles, paths e payloads adversariais.
- [ ] Clean install, schemas, skills, harnesses, browser smoke e release audit passam juntos.
- [ ] QA visual independente retorna `ACCEPT` nos viewports representativos.

## Gate final

Um marco só é concluído com commits auditáveis, testes focados, validação integrada,
screenshots atuais, console limpo, limitações registradas e worktree limpo.
