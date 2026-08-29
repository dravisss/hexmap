---
title: HexMap Universal Mapping Acceptance
baseline: 47ecad0c934dec00b64360e1aebccce697e5cf00
status: accepted
date: 2026-08-29
---

# Critérios de aceite — gramática universal e simples

## Invariantes

- Markdown continua sendo o conteúdo canônico e frontmatter YAML continua opcional e preservado.
- `.hexmap/` guarda somente visualizações, relações e estado visual; nenhuma cópia paralela do conteúdo.
- Nenhum banco, login, backend remoto, sincronização cloud ou sistema de plugins é introduzido.
- A mesma nota continua sendo um único hexágono, independentemente da visualização.
- Funcionalidade nova reutiliza `hexagons`, `clusters`, `relations` e `layout/views`; não cria um subsistema genérico de diagramas.

## Modelo

- [x] Adjacência física não altera pertencimento semântico automaticamente no modo Mosaico.
- [x] Cluster semântico pode existir sem hull visível.
- [x] Relação aceita endpoints de cluster ou hexágono e falha fechada para IDs inexistentes.
- [x] `curve` representa relação livre; `edge` representa conexão por borda entre hexágonos adjacentes.
- [x] Arquivos antigos continuam abrindo e migrações permanecem ordenadas, idempotentes e com backup.

## Gramáticas visuais

- [x] Territórios preserva a experiência atual de ilhas, hulls e relações curvas.
- [x] Mosaico cria tiling contínuo, mantém grupos sem forçar hulls e permite caminhos por bordas.
- [x] Eixos preserva a semântica X/Y já existente.
- [x] Alternar gramática não perde conteúdo, campos, relações ou posições persistidas.
- [x] Mostrar/ocultar hull é uma decisão de view, não uma mutação destrutiva do cluster.

## Experiência prática

- [x] Conectar funciona ao selecionar células ou clusters, com feedback inequívoco da origem e do destino.
- [x] Um caminho curto pode ser criado sem nova ferramenta de nível superior.
- [x] Onboarding oferece Sistema/Territórios, Jornada/Caminhos e Biblioteca de notas em linguagem de tarefa.
- [x] Modal de onboarding torna todo o fundo inerte e mantém foco/teclado dentro do diálogo.
- [x] Projeto distingue rascunho no navegador, pasta conectada e pacote portátil sem contradições.
- [x] A UI permite baixar publicação HTML e SVG, não apenas JSON/bundle ou apresentação.

## Markdown e views

- [x] Um `.md` sem frontmatter vira uma célula útil usando filename, heading e corpo.
- [x] Wikilinks podem gerar relações opcionais, com diagnóstico para destinos ausentes.
- [x] O mesmo corpus pode ter mais de uma view visual sem duplicar Markdown.
- [x] Bundles e escrita em pasta preservam views, propriedades desconhecidas e conteúdo original.

## Gates finais

- [x] Testes JS/Python, schemas, migrações, clean install, CLI, MCP e skills passam juntos.
- [x] QA visual atual cobre onboarding, Territórios, Mosaico/caminho, Eixos, projeto e publicação em desktop/tablet/mobile.
- [x] Console não contém erros; acessibilidade espacial e limitações restantes são documentadas honestamente.
- [x] Build inline e release local reproduzível passam; worktree termina limpo com commits auditáveis.
