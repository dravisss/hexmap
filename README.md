# HexMap Studio

HexMap é um editor local-first de mapas hexagonais. O conteúdo permanece em
Markdown, YAML e JSON portáteis; colaboração hospedada e MCP são extensões
opcionais do mesmo modelo.

O editor público está em [hexmap.org-agents.work](https://hexmap.org-agents.work).
O serviço expõe o MCP remoto em `https://hexmap.org-agents.work/mcp`.
O código-fonte está em [github.com/dravisss/hexmap](https://github.com/dravisss/hexmap).

## Em ação

<table>
  <tr>
    <td width="50%"><img src="assets/showcase/editor-map.png" alt="Editor HexMap em 2D com seis territórios conectados"><br><strong>Mapa vivo.</strong> Hexágonos, territórios e relações numa única superfície.</td>
    <td width="50%"><img src="assets/showcase/editor-inspector.png" alt="Painel de inspeção de uma unidade de conhecimento"><br><strong>Conteúdo no contexto.</strong> Notas, campos, aparência e relações sem perder o mapa de vista.</td>
  </tr>
  <tr>
    <td width="50%"><img src="assets/showcase/editor-axes.png" alt="Leitura por eixos X e Y no editor HexMap"><br><strong>Outras leituras.</strong> Reorganize o mesmo conteúdo por territórios, mosaico ou eixos.</td>
    <td width="50%"><img src="assets/showcase/editor-relations.png" alt="Ferramenta de conexão entre duas unidades no HexMap"><br><strong>Relações explícitas.</strong> Conecte ideias e territórios com rótulos e rotas legíveis.</td>
  </tr>
  <tr>
    <td width="50%"><img src="assets/showcase/editor-3d.png" alt="Projeção 3D do mesmo mapa HexMap"><br><strong>2D e 3D.</strong> Duas projeções do mesmo mapa canônico.</td>
    <td width="50%"><img src="assets/showcase/landing.png" alt="Landing do HexMap com demonstração interativa"><br><strong>Comece pelo mapa.</strong> Uma demonstração interativa leva direto ao editor ou a uma cópia compartilhada.</td>
  </tr>
</table>

## Estrutura

```text
apps/           interfaces web: editor e landing
collaboration/  serviço Fastify, WebSocket, SQLite e MCP remoto
local/hexmap/   CLI, MCP stdio e servidor estático local
shared/         schemas e contratos públicos
agents/         skills e harnesses para agentes
tooling/         build, validação e empacotamento
ops/             unidades systemd e operação do serviço
docs/            produto, uso, operação e referência
tests/           testes automatizados
artifacts/       saída gerada localmente (não versionada)
```

Os únicos HTMLs distribuíveis são gerados em `artifacts/web/`:

- `editor.html` — editor independente;
- `landing.html` — página inicial;
- `hexmap-source.zip` — fonte do release servida em `/hexmap-source.zip`.

Não edite `artifacts/` manualmente. As fontes são `apps/studio/` e
`apps/landing/`.

## Desenvolvimento

Requer Node 22+ e Python 3.10+.

```bash
npm ci
npm run build:web
npm test
PYTHONPATH=local python3 -m unittest tests/test_platform.py tests/test_release_security.py -v
npm run test:server
```

Para abrir os arquivos gerados localmente:

```bash
npm run serve
# http://127.0.0.1:8123
```

O servidor local abre a landing em `/` e o editor em `/app`. Para empacotar o
projeto, use `npm run release:build`; para validar o resultado, use
`npm run release:check`.

## Documentação

- [Arquitetura](ARCHITECTURE.md)
- [Guia de contribuição](CONTRIBUTING.md)
- [Documentação](docs/README.md)
- [Operação da colaboração](docs/COLLABORATION-RUNBOOK.md)
- [Instalação local](docs/INSTALLATION.md)
- [Integração de agentes](docs/REMOTE-MCP.md)
