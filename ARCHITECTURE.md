# Arquitetura do HexMap Studio

O HexMap Studio mantém um editor local-first, um serviço colaborativo opcional e
interfaces para agentes. Todos trabalham sobre o mesmo projeto canônico;
conteúdo Markdown/YAML continua legível fora do aplicativo.

```text
Pasta Markdown/YAML ou JSON canônico
                 │
                 ▼
          projeto HexMap 1.0.0
                 │
      ┌──────────┴──────────┐
      ▼                     ▼
editor local 2D/3D     salas compartilhadas
ui-v2/src/             server/ + SQLite
      │                     │
      ▼                     ├── navegador + WebSocket
index.html              └── agentes + MCP remoto

CLI e MCP stdio em Python ─ lê, valida, compõe, renderiza e exporta
```

## Fontes de verdade

| Assunto | Fonte |
|---|---|
| Interface atual | `ui-v2/src/` |
| Landing e demonstração | `landing/`, compilada em `landing.html` |
| Passagem landing → editor | `ui-v2/src/landing-handoff.js`, sessão independente |
| Pacote de código público | `hexmap-source.zip`, lista explícita em `scripts/build_landing.mjs` |
| HTML distribuído | `index.html` e `preview-inline.html`, gerados por `npm run build:inline` |
| Modelo e comandos compartilhados | `ui-v2/src/core.js` e `ui-v2/src/commands.js` |
| Colaboração e MCP remoto | `server/` |
| CLI e MCP stdio | `hexmap_platform.py`, `hexmap_cli.py`, `hexmap_mcp.py` |
| Contratos públicos | `schemas/`, `contracts/` e `migrations/` |
| Operação | `deploy/` e `docs/COLLABORATION-RUNBOOK.md` |

## Componentes

`ui-v2/src/` concentra domínio, serialização, projeções 2D/3D e adaptação para
salas. O build incorpora código, CSS e assets nos dois HTMLs distribuíveis, que
continuam funcionando sem instalação ou rede.

`landing/` é uma camada de apresentação independente que reutiliza `core.js`,
`geometry.js`, `svg.js`, `webgl.js` e os exportadores do editor. Seu HTML é
estático e autocontido. Os rascunhos e a passagem para o editor usam chaves de
sessão próprias, sem substituir o rascunho normal. O serviço hospeda a landing
em `/` e o editor em `/app`, preservando `/index.html` e as rotas de salas.
A arquitetura e os testes dessa camada estão em [`landing/README.md`](landing/README.md).

`server/` hospeda salas sobre Fastify e SQLite. Pessoas e agentes usam as mesmas
validações, comandos semânticos, revisões e regras de autorização.

O núcleo Python continua independente do servidor: valida workspaces,
disponibiliza CLI/MCP local e produz exportações portáteis.

## Limites operacionais

- O modo local não exige conta, banco ou backend.
- Uma sala hospedada é uma cópia explícita; não há sincronização automática com
  a pasta original.
- Escritas compartilhadas exigem autoridade, revisão atual e validação completa.
- 2D e 3D projetam o mesmo estado canônico.

## Diretórios essenciais

```text
assets/       assets incorporados no HTML distribuível
contracts/    contratos e erros públicos
deploy/       serviço, proxy e backup
docs/         uso, operação e integração
examples/     mapas e workspace mínimos
landing/      narrativa, exemplos e adaptador da demonstração
migrations/   migrações versionadas
schemas/      JSON Schemas públicos
scripts/      build, release e verificações
server/       serviço colaborativo opcional
skills/       skills portáteis para agentes
tests/        testes do contrato, colaboração e pacote
ui-v2/        fonte editável do editor atual
```

## Verificação

```bash
npm test
npm run test:server
python3 validate_package.py
python3 scripts/check_docs.py
npm run build:web
npm run test:landing
```
