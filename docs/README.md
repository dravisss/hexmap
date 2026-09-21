# Documentação do HexMap

## Comece aqui

| Preciso entender… | Leia primeiro |
|---|---|
| como o repositório se encaixa | [`../ARCHITECTURE.md`](../ARCHITECTURE.md) |
| o produto e seus princípios | [`product/PRODUCT.md`](product/PRODUCT.md) |
| como usar sem instalar | [`HOSTED-SERVICE.md`](HOSTED-SERVICE.md) |
| como desenvolver e validar | [`../CONTRIBUTING.md`](../CONTRIBUTING.md) e [`development/VALIDATION.md`](development/VALIDATION.md) |
| como operar o servidor | [`COLLABORATION-RUNBOOK.md`](COLLABORATION-RUNBOOK.md) |

Os READMEs de `apps/`, `collaboration/`, `shared/`, `agents/`, `tests/`, `ops/`
e `tooling/` explicam cada área no próprio contexto.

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
- [`agents/LLM_INTEGRATION.md`](agents/LLM_INTEGRATION.md): CLI, MCP local e Agent
  Skills para fluxos determinísticos.
- [`../agents/skills/collaborate-hexmap/SKILL.md`](../agents/skills/collaborate-hexmap/SKILL.md):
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

## Quero operar e validar

- [`PLATFORM-HARDENING-REQUIREMENTS.md`](PLATFORM-HARDENING-REQUIREMENTS.md):
  requisitos de plataforma e release.
- [`RELEASE.md`](RELEASE.md): construção e verificação dos artefatos locais.

## Documentos de referência

- [`../ARCHITECTURE.md`](../ARCHITECTURE.md): mapa atual de componentes,
  dependências, estados e fontes de verdade;
- [`product/PRODUCT.md`](product/PRODUCT.md): público, propósito e princípios;
- [`product/DESIGN.md`](product/DESIGN.md): linguagem visual e componentes;
- [`reference/WORKSPACE.md`](reference/WORKSPACE.md): pasta Markdown/YAML e estado visual;
- [`reference/ROUTING.md`](reference/ROUTING.md): relações e solver geométrico;
- [`agents/UNIVERSAL-MAPPING.md`](agents/UNIVERSAL-MAPPING.md): gramática do mapa;
- [`agents/UNIVERSAL-AGENT-PLATFORM.md`](agents/UNIVERSAL-AGENT-PLATFORM.md): CLI, MCP
  local e portabilidade entre harnesses;
- [`agents/LLM_INTEGRATION.md`](agents/LLM_INTEGRATION.md): uso das cinco skills.

O modo local continua sendo o caminho canônico para arquivos Markdown/YAML. A
colaboração e o MCP remoto são capacidades opcionais sobre cópias explícitas.
