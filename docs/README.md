# Documentação do HexMap

## Comece aqui

| Preciso entender… | Leia primeiro |
|---|---|
| como o repositório se encaixa | [`../ARCHITECTURE.md`](../ARCHITECTURE.md) |
| o produto e seus princípios | [`../PRODUCT.md`](../PRODUCT.md) |
| como usar sem instalar | [`HOSTED-SERVICE.md`](HOSTED-SERVICE.md) |
| como desenvolver e validar | [`../CONTRIBUTING.md`](../CONTRIBUTING.md) e [`../VALIDATION.md`](../VALIDATION.md) |
| como operar o servidor | [`COLLABORATION-RUNBOOK.md`](COLLABORATION-RUNBOOK.md) |

Os READMEs de `ui-v2/`, `server/`, `contracts/`, `skills/`, `tests/`, `deploy/`,
`qa/`, `previews/` e `scripts/` explicam cada área no próprio contexto.

## Quero usar o produto

- [`HOSTED-SERVICE.md`](HOSTED-SERVICE.md): usar a instância pública, publicar
  uma cópia local, convidar pessoas ou agentes e recuperar uma sala.
- [`INSTALLATION.md`](INSTALLATION.md): instalar por PyPI, fonte ou pacote
  standalone e executar localmente.
- [`BROWSER-COMPATIBILITY.md`](BROWSER-COMPATIBILITY.md): navegadores e APIs de
  pasta suportados.
- [`PRIVACY.md`](PRIVACY.md): diferença entre dados locais e dados enviados a
  uma sala hospedada.

## Quero conectar um agente

- [`REMOTE-MCP.md`](REMOTE-MCP.md): configurar ChatGPT, Claude ou outro cliente
  MCP e usar as ferramentas semânticas do mapa.
- [`../LLM_INTEGRATION.md`](../LLM_INTEGRATION.md): CLI, MCP local e Agent
  Skills para fluxos determinísticos.
- [`../skills/collaborate-hexmap/SKILL.md`](../skills/collaborate-hexmap/SKILL.md):
  sequência operacional reutilizável para colaboração.

## Quero entender ou operar a colaboração

- [`COLLABORATION-API.md`](COLLABORATION-API.md): contrato HTTP, WebSocket, MCP,
  autoridade, revisões e limites.
- [`COLLABORATION-SECURITY.md`](COLLABORATION-SECURITY.md): fronteiras, segredos,
  proteção de transporte e limitações.
- [`COLLABORATION-RUNBOOK.md`](COLLABORATION-RUNBOOK.md): diagnóstico, backup,
  restore, atualização e incidentes.
- [`COLLABORATION-DEPLOYMENT.md`](COLLABORATION-DEPLOYMENT.md): topologia
  verificada da instância oficial.

## Quero conferir as decisões e evidências

- [`COLLABORATION-E0.md`](COLLABORATION-E0.md): confronto entre a especificação
  inicial e o repositório real.
- [`COLLABORATION-ACCEPTANCE.md`](COLLABORATION-ACCEPTANCE.md): critérios,
  ensaios, capacidade medida e limites honestos.
- [`PLATFORM-HARDENING-REQUIREMENTS.md`](PLATFORM-HARDENING-REQUIREMENTS.md):
  requisitos de plataforma e release.
- [`RELEASE.md`](RELEASE.md): construção e verificação dos artefatos locais.

## Documentos canônicos na raiz

- [`../ARCHITECTURE.md`](../ARCHITECTURE.md): mapa atual de componentes,
  dependências, estados e fontes de verdade;
- [`../PRODUCT.md`](../PRODUCT.md): público, propósito e princípios;
- [`../DESIGN.md`](../DESIGN.md): linguagem visual e componentes;
- [`../WORKSPACE.md`](../WORKSPACE.md): pasta Markdown/YAML e estado visual;
- [`../ROUTING.md`](../ROUTING.md): relações e solver geométrico;
- [`../UNIVERSAL-MAPPING.md`](../UNIVERSAL-MAPPING.md): gramática do mapa;
- [`../UNIVERSAL-AGENT-PLATFORM.md`](../UNIVERSAL-AGENT-PLATFORM.md): CLI, MCP
  local e portabilidade entre harnesses;
- [`../LLM_INTEGRATION.md`](../LLM_INTEGRATION.md): uso das cinco skills.

## Registros históricos

[`history/`](history/) guarda a auditoria V9, o plano local-first executado e o
backlog resolvido. `production/` preserva o discovery que originou o renderer
3D; `qa/` e `previews/` preservam evidências datadas. Esses materiais ajudam a
reconstruir decisões, mas não substituem esta arquitetura, os contratos ou o
runtime atuais.

O modo local continua sendo o caminho canônico para arquivos Markdown/YAML. A
colaboração e o MCP remoto são capacidades opcionais sobre cópias explícitas.
