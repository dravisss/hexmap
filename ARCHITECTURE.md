# Arquitetura do HexMap Studio

Este é o ponto de entrada para entender o repositório. O HexMap possui um
produto local-first, um serviço colaborativo opcional e superfícies para
agentes. Todos compartilham o mesmo projeto canônico; não existem modelos de
dados separados para 2D, 3D, servidor ou MCP.

## Modelo mental em 30 segundos

```text
Pasta Markdown/YAML ou JSON canônico
                 │
                 ▼
       projeto HexMap 1.0.0
          │             │
          │             └──────────────┐
          ▼                            ▼
 editor local 2D/3D            servidor colaborativo
   ui-v2/src/                  server/ + SQLite
          │                            │
          ▼                            ├── navegador + WebSocket
 index.html autocontido                └── agentes + MCP remoto

 CLI/MCP local em Python ───── lê, valida, compõe, renderiza e exporta
```

O modo local funciona sem o servidor. Uma sala hospedada recebe uma cópia
explícita do projeto e não sincroniza silenciosamente com a pasta original.

## Fontes de verdade

| Assunto | Fonte canônica | Observação |
|---|---|---|
| Modelo público | `schemas/` e `contracts/` | Compatibilidade e limites estáveis. |
| Interface atual | `ui-v2/src/` | Fonte editável do editor servido atualmente. |
| HTML distribuído | `index.html` e `preview-inline.html` | Gerados por `npm run build:inline`; não editar à mão. |
| Comandos compartilhados | `ui-v2/src/commands.js` | Usados pelo editor e pelo servidor. |
| Colaboração | `server/` | HTTP, WebSocket, persistência, leases e MCP remoto. |
| Automação local | `hexmap_platform.py`, `hexmap_cli.py`, `hexmap_mcp.py` | CLI e MCP stdio portáteis. |
| Skills | `skills/` | Fluxos locais, hospedados e híbridos para agentes. |
| Operação oficial | `deploy/` e `docs/COLLABORATION-RUNBOOK.md` | Configuração e procedimentos da VPS. |
| Evidência | `qa/` e `previews/` | Prova de rodadas anteriores; não é fonte de runtime. |

## Superfícies do produto

### 1. Editor local-first

`ui-v2/src/` contém a experiência atual. Seus módulos principais são:

- `core.js`: entidades, validação e modelo de domínio;
- `commands.js`: mutações semânticas e efeitos reversíveis;
- `compat.js`: conversão entre o contrato público e o estado da UI;
- `files.js`: pasta, bundle e serialização;
- `app.js`: composição da aplicação e interações;
- `svg.js` e `webgl.js`: projeções 2D e 3D do mesmo estado;
- `collab/`: adaptação do editor para salas compartilhadas.

O build de `ui-v2/scripts/build.mjs` incorpora código, CSS e assets em
`index.html` e `preview-inline.html` para preservar o uso sem instalação.

### 2. Núcleo portátil local

O núcleo Python oferece operações determinísticas para shell, agentes e
publicação:

- `hexmap_platform.py`: workspace, composição, validação, render e bundles;
- `hexmap_cli.py`: envelopes JSON para linha de comando;
- `hexmap_mcp.py`: MCP stdio local;
- `hexmap_export.py`: publicação portátil;
- `migrations/`: migrações versionadas e idempotentes.

Essa superfície continua independente do serviço colaborativo.

### 3. Serviço colaborativo

`server/` hospeda salas compartilhadas sobre Fastify e SQLite:

- `app.js`: rotas HTTP, WebSocket, segurança e montagem do MCP;
- `rooms/service.js`: autoridade, revisões, comandos e snapshots;
- `rooms/leases.js`: reservas temporárias para movimentos concorrentes;
- `storage/`: schema e conexão SQLite;
- `protocol.js`: mensagens WebSocket fechadas e versionadas;
- `mcp.js`, `mcp-map.js` e `mcp-edit.js`: ferramentas semânticas para agentes;
- `admin.js`: diagnóstico, grants, backup e restauração.

O servidor usa `ui-v2/src/core.js` e `ui-v2/src/commands.js`; assim, pessoas e
agentes passam pela mesma validação de domínio.

### 4. Compatibilidade 0.10

Os módulos JavaScript na raiz (`app.js`, `workspace.js`, `router.js`, `hex.js`,
`markdown.js`, `frontmatter.js` e `data.js`) preservam a superfície modular,
testes e artefatos da linhagem 0.10. Eles não são a fonte da interface visual
atual. Alterações de produto devem começar em `ui-v2/src/`; mudanças no contrato
ou compatibilidade podem exigir ajustes nas duas superfícies.

`renderers/three-view.js` é a fonte do adapter Three.js compatível. Os arquivos
`three-view.bundle.js` e `three-view.inline.js` são derivados pelo build 3D.

## Fluxos de dados

### Local

```text
notas/*.md + hexmap.yaml
            │
            ├── conteúdo canônico
            ▼
.hexmap/map.json + .hexmap/views/*.json
            │
            └── posição, relações e aparência
```

O editor deve detectar conflitos externos e nunca apagar Markdown
automaticamente. O bundle portátil representa os mesmos arquivos quando o
navegador não pode abrir uma pasta.

### Hospedado

```text
sessão + membership + projeto + revisão
                 │
       comando com expectedRevision
                 │
     validação + lease + persistência
                 │
     broadcast para pessoas e agentes
```

`accessKey`, convites e chaves de recuperação são segredos. A sala mantém
revisões confirmadas; prévias de movimento são efêmeras.

### Híbrido

```text
projeto local validado ── publicação explícita ──► nova sala
projeto local          ◄── exportação explícita ── snapshot da sala
```

Não há sincronização bidirecional automática.

## Onde fazer cada mudança

| Intenção | Comece em | Valide com |
|---|---|---|
| Interface, interação ou 2D/3D | `ui-v2/src/` | `npm test`, browser smoke e QA visual |
| Entidade ou comando semântico | `ui-v2/src/core.js`, `commands.js` | testes de compatibilidade e colaboração |
| Formato público | `schemas/`, `contracts/`, `migrations/` | CLI, round-trip e política fail-closed |
| Workspace/CLI/MCP local | `hexmap_platform.py`, `hexmap_cli.py`, `hexmap_mcp.py` | testes Python e certificação de harnesses |
| Sala, concorrência ou MCP remoto | `server/` | `npm run test:server` e fluxo de dois clientes |
| Deploy ou backup | `deploy/` | runbook, health checks e restauração |
| Skill de agente | `skills/` | skill validator, pacote limpo e teste do catálogo MCP |
| Documentação | `README.md`, `docs/` e README do diretório | `python3 scripts/check_docs.py` |

## Diretórios

```text
assets/                 assets incorporados ou distribuídos
contracts/              contratos públicos e protocolo versionado
deploy/                 unidades de serviço, proxy e backup
docs/                   guias de uso, operação e colaboração
examples/               mapas e workspace mínimos
harnesses/              certificação de clientes de agentes
migrations/             migrações do contrato local
previews/               evidência visual gerada
production/             histórico do discovery e direção 3D
qa/                     relatórios e contraprovas de releases
renderers/              fonte do adapter Three.js compatível
schemas/                JSON Schemas públicos
scripts/                build, release e verificações do repositório
server/                 serviço colaborativo opcional
signature-prototype/    protótipo histórico ainda reproduzível
skills/                 cinco Agent Skills portáteis
tests/                  testes unitários, servidor, browser e carga
ui-v2/                  fonte da interface atual
```

Cada diretório operacional principal possui seu próprio `README.md`. Para
documentação por audiência, consulte [`docs/README.md`](docs/README.md).

## Artefatos e histórico

- `index.html`, `preview-inline.html`, `three-view.bundle.js` e
  `three-view.inline.js` são artefatos versionados porque fazem parte da
  distribuição sem build.
- `previews/` e `qa/` guardam evidência observável. Não derive arquitetura nova
  apenas de uma captura ou relatório antigo.
- `production/` e `signature-prototype/` registram a exploração que originou o
  renderer 3D; a implementação atual vive em `ui-v2/` e `renderers/`.
- `_incoming/`, `build/`, `dist/`, `node_modules/` e `*.egg-info/` são áreas
  locais ou geradas e não fazem parte da arquitetura publicada.
- `docs/history/` guarda auditoria, plano de implementação e backlog concluídos;
  esses arquivos não são roadmaps ativos.

## Invariantes

1. Markdown/YAML e o contrato 1.0.0 permanecem legíveis fora do aplicativo.
2. 2D e 3D são projeções do mesmo estado.
3. Posição, pertencimento, relação, conteúdo e aparência são decisões distintas.
4. O servidor colaborativo é opcional; falhas nele não impedem o modo local.
5. Escritas compartilhadas exigem autoridade, revisão atual e validação completa.
6. Publicação local↔hospedada é sempre uma cópia explícita.
7. Artefato gerado, teste verde ou HTTP 200 não substituem aceite visual e
   operacional proporcional ao risco.

## Comandos essenciais

```bash
npm test
npm run test:server
python3 validate_package.py
python3 scripts/check_docs.py
npm run build:inline
```

Os comandos de instalação, release e operação estão em
[`docs/INSTALLATION.md`](docs/INSTALLATION.md),
[`docs/RELEASE.md`](docs/RELEASE.md) e
[`docs/COLLABORATION-RUNBOOK.md`](docs/COLLABORATION-RUNBOOK.md).
