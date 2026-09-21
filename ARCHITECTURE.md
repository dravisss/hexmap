# Arquitetura do HexMap

HexMap tem uma fonte canônica local e três formas de acesso: editor web, CLI/MCP
local e colaboração hospedada. Markdown, YAML e JSON não dependem do serviço
para permanecerem legíveis e versionáveis.

```text
Mapa Markdown/YAML ou JSON
            │
            ▼
      modelo HexMap
     ┌──────┼──────┐
     ▼      ▼      ▼
 editor   CLI/MCP  salas + MCP remoto
  web      local      opcional
```

## Limites claros

| Área | Diretório | Responsabilidade |
|---|---|---|
| Editor | `apps/studio/` | UI V2, domínio web e build do editor |
| Landing | `apps/landing/` | apresentação e passagem explícita ao editor |
| Colaboração | `collaboration/` | HTTP, WebSocket, SQLite, autorização e MCP remoto |
| Uso local | `local/hexmap/` | CLI, MCP stdio, exportação e servidor estático |
| Contratos | `shared/` | schemas JSON e erros/contratos públicos |
| Agentes | `agents/` | skills e harnesses versionados |
| Ferramentas | `tooling/` | builds, checks, QA e pacotes de release |
| Operação | `ops/` | serviço systemd, proxy e backup |

## Fluxo de build e publicação

`npm run build:web` gera `artifacts/web/editor.html`, `landing.html` e
`hexmap-source.zip`. Esses são os únicos arquivos web servidos tanto pelo
servidor local quanto pelo serviço de colaboração. `artifacts/` é descartável e
não entra no Git.

O serviço hospedado preserva as URLs públicas: landing em `/`, editor em `/app`,
salas em `/salas/*` e MCP remoto em `/mcp`. A troca de release só substitui o
código e os artefatos; a base SQLite fica fora do diretório de release.

## Verificação

```bash
npm run build:web
npm test
npm run test:landing
npm run test:server
PYTHONPATH=local python3 tooling/validate_package.py
```
