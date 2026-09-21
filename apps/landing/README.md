# Landing do HexMap Studio

Página editorial com demonstração real do produto. O mapa usa o domínio e os renderizadores do editor; a landing não mantém uma segunda ontologia nem um formato paralelo de arquivo.

## Abrir e reconstruir

Com os arquivos já gerados, abra `../../artifacts/web/landing.html` diretamente.
Para navegação e downloads por HTTP, rode `npm run serve` na raiz e acesse
`http://127.0.0.1:8123/`.

Para desenvolver, use Node.js 22 ou superior (validação local também em Node 24):

```sh
npm ci
npm run build:web
npm run test:landing
```

O build produz três entregáveis em `artifacts/web/`:

- `landing.html`: página autocontida, sem CDN ou fontes remotas;
- `editor.html`: o editor, preservado como produto independente;
- `hexmap-source.zip`: distribuição do código desta versão, com lista explícita de arquivos públicos. Não contém `.git`, `.runtime`, dependências instaladas, bancos ou arquivos de ambiente.

`build:inline` continua reconstruindo apenas o editor. `build:landing` gera a landing e atualiza o arquivo de código-fonte. Antes de distribuir o conjunto, use `build:web`, nessa ordem, para não incluir um editor antigo no ZIP.

## Onde alterar

| Arquivo | Responsabilidade |
| --- | --- |
| `index.html` | Texto, seções e estrutura semântica. Não é o HTML final distribuído. |
| `styles.css` | Tokens, composição, responsividade e estados de interação. |
| `content.js` | Exemplos didáticos e transformações das leituras. Sem acesso ao DOM. |
| `demo.js` | Adaptador do domínio real: gesto, seleção, conexão, câmera, histórico e ciclo de vida. |
| `main.js` | Navegação da página, diálogos, rascunhos da aba, downloads e CTAs. |
| `markup.js` | Ícones e isolamento dos SVGs. Evita IDs repetidos e CSS global vazando de snapshots. |
| `../studio/src/landing-handoff.js` | Passagem validada para o editor, com sessão isolada. |
| `../../tooling/build_landing.mjs` | Empacotamento estático e distribuição do código-fonte. |
| `../../collaboration/pages.js` | CSP por hash e adaptação das URLs para a versão hospedada. |

As malhas 3D e os rótulos SVG usam a mesma projeção. O adaptador converte a câmera relativa ao centro da landing para a câmera absoluta esperada por `WebGLSurface`.

## Rotas

No serviço colaborativo Node:

- `/` e `/landing.html`: landing;
- `/app`, `/app/`, `/index.html`, `/preview-inline.html`: editor (aliases de compatibilidade);
- `/salas`, `/salas/nova`, `/salas/:roomId`, `/entrar` e `/acesso`: fluxos existentes do editor;
- `/mcp` e `/api/v1/*`: APIs existentes;
- `/hexmap-source.zip`: somente o arquivo público construído pelo build.

O servidor Python estático abre a landing em `/` quando ela existe e mantém `/app` como atalho para o editor. Um processo Python iniciado antes desta alteração precisa ser reiniciado para assumir os novos atalhos; o caminho explícito `/landing.html` funciona sem trocar o processo.

Não há publicação automática na VPS. Reconstrua os artefatos, valide e siga o runbook antes de uma atualização autorizada.

## O que a demonstração faz

Ler e editar notas; criar uma ideia; arrastar unidades e territórios; conectar unidades ou territórios; desfazer/refazer; alternar territórios, mosaico e eixos; visualizar em 2D ou WebGL 3D; baixar ZIP ou JSON canônico; inspecionar os arquivos reais; continuar no editor.

No desktop, o mapa acompanha a primeira parte da narrativa. O scroll muda somente a ênfase das conexões, nunca o conteúdo. As leituras mudam por ação explícita. No mobile, o mapa não é sticky e a página continua rolável; a pessoa ativa o arraste e pode percorrer territórios ou abrir uma lista acessível do conteúdo.

A passagem `?landing=<id>` usa `sessionStorage` com identidade opaca, limite de tamanho e validade de 24 horas para a transferência inicial. O editor guarda as mudanças dessa sessão em chaves próprias. O rascunho normal de `localStorage` não é substituído. A aba não é backup permanente: exportar continua sendo a forma explícita de guardar uma cópia.

Storage negado, payload inválido ou quota insuficiente oferecem um caminho de download/importação. O modo sem JavaScript mantém conteúdo e mapa estático visíveis. Perda do contexto WebGL retorna ao 2D sem mudar os dados.

## Agentes e salas: limites explícitos

O botão de agente aplica uma alteração pré-definida, identificada como exemplo guiado. Não há modelo de IA, cobrança nem endpoint de geração aberto nesta página. O guia informa o endereço MCP real e explica como usar um agente externo.

Na landing hospedada, “Criar uma sala deste mapa” transporta o mapa para o editor e abre o fluxo existente de identificação e confirmação. Nada é publicado antes da confirmação. Na landing local, um diálogo orienta o download e a importação no serviço hospedado; não promete atravessar origens com storage compartilhado.

## Código aberto e destino do GitHub

O endereço declarado em `pyproject.toml`, `https://github.com/dravisss/hexmap-studio`, retornou HTTP 404 na verificação pública realizada nesta entrega. Por isso, a página oferece um download funcional do código-fonte em vez de um CTA quebrado. O canal público de contribuições permanece indicado como pendente de confirmação, sem métricas ou comunidade inventadas.

Depois de confirmar um repositório acessível, atualize `repository` e `repositoryPublic` no build. Refaça os testes de links antes de publicar.

## Verificação

`tests/landing.test.mjs` cobre fixtures, portabilidade, leituras, história, colisões, isolamento, payloads inválidos, CSP e rotas. `tooling/landing_browser_qa.py` testa o build real em Chromium, incluindo conteúdo, arraste, teclado, conexões, ZIP, storage negado, modo sem JavaScript e perda de WebGL. Também verifica pixels do canvas contra os centros das unidades SVG para detectar desalinhamento entre malhas e rótulos.

`tooling/landing_hosted_qa.py` cria um serviço e um banco temporários em loopback, percorre landing → editor → confirmação → sala e encerra o processo. Não toca na instância pública. `HEXMAP_NODE` pode indicar explicitamente o runtime Node a usar.

Qualquer saída temporária de QA fica em `.runtime/` e é ignorada pelo Git; o repositório não retém previews, capturas ou relatórios de evidência.

A verificação automatizada não substitui testes futuros em celular físico, Safari/Firefox ou com leitor de tela. Não há alegação de certificação WCAG completa.
