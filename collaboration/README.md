# Serviço colaborativo

Servidor opcional para salas compartilhadas entre pessoas e agentes. O editor
local não depende deste diretório.

## Componentes

- `start.js`: processo HTTP de produção;
- `app.js`: Fastify, rotas, WebSocket, cookies, CSRF, CSP e MCP;
- `protocol.js`: protocolo WebSocket versionado;
- `rooms/service.js`: memberships, revisões, comandos, atividade e snapshots;
- `rooms/leases.js`: reservas temporárias de recursos;
- `rooms/snapshot-worker.js` e `snapshot-writer.js`: materialização fora da
  requisição;
- `storage/database.js` e `storage/schema.js`: SQLite e migração interna;
- `mcp.js`: catálogo remoto e autoridade;
- `mcp-map.js`: criação semântica de mapas;
- `mcp-edit.js`: edição, territórios, relações e aparência;
- `admin.js`: doctor, grants, backup e restore.

## Fluxo de escrita

```text
sessão → membership → snapshot/revisão → validação do comando
      → lease quando necessário → transação SQLite → broadcast
```

O servidor reutiliza `../apps/studio/src/core.js` e `commands.js`. Não crie um segundo
modelo de domínio aqui.

## Comandos

```bash
npm run server:start
npm run server:doctor
npm run test:server
npm run test:collaboration-browser
npm run test:load-collaboration
```

Contrato e operação: [`../docs/COLLABORATION-API.md`](../docs/COLLABORATION-API.md),
[`../docs/COLLABORATION-SECURITY.md`](../docs/COLLABORATION-SECURITY.md) e
[`../docs/COLLABORATION-RUNBOOK.md`](../docs/COLLABORATION-RUNBOOK.md).
