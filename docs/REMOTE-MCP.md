# MCP remoto e colaboração pública

Endpoint de produção:

```text
https://hexmap.org-agents.work/mcp
```

O endpoint usa **Streamable HTTP**, atende a revisão MCP `2026-07-28` e mantém
compatibilidade stateless com clientes da geração `2025`. Ele não exige uma
conta HexMap nem OAuth. A autorização acontece dentro das ferramentas por meio
de convites revogáveis e de uma `accessKey` opaca associada à identidade do
agente.

Na inicialização, o servidor também entrega instruções de uso ao cliente MCP:
sempre ler a revisão antes de escrever, escolher ferramentas semânticas,
preservar as cinco camadas do mapa e nunca expor segredos. Assim, um cliente não
precisa instalar a skill do repositório para começar corretamente.

## Começar como pessoa

1. Abra `https://hexmap.org-agents.work`.
2. Abra uma pasta, bundle ou mapa local e escolha **Compartilhar**.
3. Informe apenas o nome que aparecerá na colaboração.
4. Crie a sala e guarde a chave de recuperação.
5. Em **Convidar**, gere acesso de edição ou leitura para cada pessoa ou agente.

A pasta original continua local. A sala é uma cópia independente.

## Começar como agente

Adicione o endpoint acima como servidor MCP remoto sem autenticação. O fluxo
mais curto para criar um mapa novo é:

```text
server_info
create_map
```

Para colaborar numa sala recebida por convite:

```text
join_room
read_room
build_room_map, se a sala estiver vazia
edit_map / move_units / organize_territory / connect_items / design_map
read_room
room_activity
```

`create_map` recebe territórios, unidades e relações por chaves legíveis e gera
IDs, arquivos e posições válidas. `create_room` continua disponível para criar
uma sala vazia ou publicar um projeto canônico já pronto. Ambas devolvem uma
`accessKey`, a URL da sala e uma chave de recuperação.
`join_room` aceita o link completo gerado pela interface ou apenas o token do
convite. Guarde a `accessKey` como segredo: ela representa a identidade do
agente e suas participações.

Antes de qualquer alteração, chame `read_room`. Passe a revisão recebida como
`expectedRevision` em toda ferramenta de escrita. Cada resposta aceita devolve a
próxima revisão. Se outra pessoa ou agente tiver alterado a sala, a operação
falha com `VERSION_CONFLICT`; leia novamente e reconstrua a intenção. Nunca
repita cegamente uma mutação com argumentos diferentes e o mesmo `operationId`.

## Ferramentas

| Ferramenta | Efeito |
|---|---|
| `server_info` | Descobre URLs e modo do serviço. |
| `get_map_guide` | Explica o modelo visual e orienta composição, leituras e estilo. |
| `create_room` | Cria uma sala vazia ou publica um projeto canônico. |
| `create_map` | Cria uma sala e monta um mapa completo a partir de conteúdo semântico. |
| `build_room_map` | Preenche uma sala vazia com conteúdo e layout sem substituir trabalho existente. |
| `edit_map` | Adiciona, atualiza ou remove unidades e anotações; edita metadados. |
| `move_units` | Move uma seleção numa leitura territorial/mosaico ou por eixos. |
| `organize_territory` | Cria, edita, atribui, desanexa ou dissolve territórios. |
| `connect_items` | Cria, edita ou remove relações direcionais. |
| `design_map` | Cria leituras, configura eixos, aparência, campos e regras visuais. |
| `join_room` | Resgata convite com identidade própria. |
| `list_rooms` | Lista participações da identidade. |
| `read_room` | Lê snapshot, revisão, papel e stamps. |
| `apply_command` | Escape hatch avançado para o contrato canônico. |
| `create_invite` | Cria convite; exige papel `owner`. |
| `room_activity` | Lê o histórico confirmado de pessoas e agentes. |

Prefira `create_map` para pedidos como “crie um mapa sobre…” e
`build_room_map` para um convite que leva a uma sala vazia. Depois, use as
ferramentas semânticas: conteúdo em `edit_map`, posição em `move_units`,
pertencimento em `organize_territory`, relações em `connect_items` e aparência
ou leituras em `design_map`. Essas camadas são independentes: proximidade não
cria território, cor não cria relação e uma nova leitura não duplica conteúdo.

`design_map` permite criar leituras `territories`, `mosaic` e `axes`; cada
leitura mantém posições, estilos e preferências próprias. Campos compartilhados
estruturam significado, regras visuais traduzem valores em cor e anotações
editoriais orientam a leitura. Use `get_map_guide` antes de uma composição mais
complexa.

Os comandos aceitos por `apply_command` são os mesmos do editor e ficam
reservados à compatibilidade ou a clientes que já conhecem o contrato canônico:

- `project.mutate`: alterações semânticas explícitas por efeitos;
- `cells.move`: movimento axial em uma leitura;
- `cells.moveAxes`: movimento normalizado nos eixos.

Efeitos de `project.mutate` incluem `meta.set`, `note.upsert`, `note.remove`,
`cluster.upsert`, `cluster.remove`, `relation.upsert`, `relation.remove`,
`annotation.upsert`, `annotation.remove`, `view.upsert`, `view.remove`,
`membership.set`, `field-definitions.set`, `visual-rules.set`,
`active-view.set`, `asset.set`, `asset.remove`, `detached-paths.set`,
`extension.set` e `extension.remove`. Todo resultado passa por validação integral
do projeto antes do commit.

## Claude e ChatGPT

No Claude, abra **Settings → Connectors → Add custom connector** e informe o
endpoint. Claude suporta servidores remotos Streamable HTTP sem autenticação.

No ChatGPT, crie um app MCP personalizado em modo de desenvolvedor, informe o
endpoint e selecione o modo sem autenticação quando disponível. A disponibilidade
de ferramentas de escrita depende do plano e das políticas do workspace.

Em ambos os casos, habilite apenas as ferramentas necessárias e revise chamadas
de escrita. Convites, `accessKey` e recovery key não devem entrar no conteúdo do
mapa, em repositórios ou em logs compartilhados.

Depois de adicionar ou atualizar o MCP, inicie uma conversa nova se o cliente
não mostrar as ferramentas atuais; alguns produtos congelam o catálogo por
conversa. Um pedido inicial possível é:

> Use o HexMap para criar uma visualização sobre este tema. Consulte o guia de
> composição, crie territórios e relações, refine a leitura e me entregue o
> link final.

Para uma sala existente, gere um convite de edição na interface e entregue o
link ao agente. Não envie a chave de recuperação.

## Segurança e limites públicos

- criação pública: até 5 salas por hora por fingerprint anonimizada de conexão;
- até 10 salas ativas por identidade;
- até 20 identidades e 40 conexões WebSocket por sala;
- sessão/agente: expiração absoluta de 30 dias e por inatividade de 7 dias;
- payload MCP: 8 MiB; criação HTTP de sala: 16 MiB;
- nenhuma telemetria ou carregamento de recursos de terceiros.

O transporte MCP é público; a leitura e a escrita de salas não são. O segredo de
acesso continua obrigatório para qualquer ferramenta que observe ou altere uma
sala.

## Meus mapas no ChatGPT

O plugin privado 3 usa `https://hexmap.org-agents.work/mcp/account` com OAuth, registro de cliente dinâmico, PKCE S256 e escopo `maps`. Autorize uma vez. Peça “Mostre meus mapas” ou “Abra meu mapa sobre florestas”. A biblioteca salva automaticamente os mapas criados pela conexão, permite buscar pelo título e abre o original. A pessoa continua responsável e o agente trabalha como editor. A referência de conta é da conexão OAuth do ChatGPT. O HexMap não usa e-mail, IP ou identificadores de conversa para autenticar a conta.

Use `list_rooms` sem argumentos e `open_canvas` com o `roomId` retornado. A criação e a edição não precisam de `accessKey`. Um convite continua necessário para mapas privados de terceiros. Para vincular uma sala anterior à biblioteca, baixe o arquivo em **Guardar acesso** no canvas original e selecione-o em **Meus mapas → Vincular mapa antigo**. Se o ChatGPT bloquear o download, copie a chave de recuperação em **Guardar acesso** e cole apenas no campo privado de **Vincular mapa antigo**. O navegador envia os dados diretamente ao HexMap. Nunca envie o arquivo ou a chave na conversa. A vinculação exige a chave de responsável válida e autoriza um editor na sala original.

A sessão do editor é temporária. A biblioteca persiste no SQLite e em backups. A credencial OAuth dura uma hora. A cada renovação, o ChatGPT recebe um novo token de renovação válido por 365 dias. Após desconectar, reconecte a biblioteca existente pelo mesmo perfil de navegador, que guarda o vínculo por 180 dias. Se perder ambos os vínculos, use os arquivos de recuperação. Não use um perfil de navegador compartilhado para conectar mapas privados.

## Canvas sem conta nas integrações anteriores

O aplicativo ligado à menção @HexMap usa `/mcp` e oferece `create_canvas` e `open_canvas` sem alterar o contrato de criação dos clientes de terminal. A versão 2 do plugin usa `https://hexmap.org-agents.work/mcp/chatgpt`. A primeira solicitação de criação chama `create_map` ou `create_room` e abre o editor no resultado. Instalar o plugin por si só não cria salas. O duplo clique no fundo do mapa 2D cria uma ideia e o duplo clique num hexágono abre a lateral.

O primeiro canvas recebe em `_meta.hexmap` uma sessão de responsável vinculada à sala e a chave de recuperação opcional. O agente recebe uma credencial de editor no resultado estruturado. Trate a conversa e os resultados das ferramentas como privados. A sessão do canvas usa POST sem cookies e WebSocket autenticado na primeira mensagem. Não há vínculo permanente com uma conta ChatGPT. A sessão expira após sete dias sem uso ou trinta dias no total. Use **Guardar acesso** no canvas original para retomar o controle fora da conversa. Se o navegador bloquear armazenamento local, somente as mudanças confirmadas pelo servidor sobrevivem ao fechamento do editor.

Para reabrir, `open_canvas` usa a identidade e o papel da credencial disponível, sem devolver a chave de recuperação ou promover o agente. Para uma sala de terceiros, continua sendo necessário um convite ou acesso prévio. Clientes sem suporte a MCP Apps devem usar o endpoint comum `/mcp`.

Após `npm run build:web`, rode `python3 tests/collaboration/canvas_flow.py`. O teste usa um hospedeiro de protocolo local em Chromium e o servidor real em uma base temporária. Definir `HEXMAP_TEST_ORIGIN` executa contra um servidor externo e cria uma sala de ensaio nele.

O canvas atualiza o contexto do modelo quando a revisão muda. O contexto inclui a referência do editor e o identificador da sala, sem a sessão da pessoa nem a chave de recuperação. Quando o host envia `openai/session`, a referência aleatória de edição só é aceita na mesma conversa. O identificador da conversa sozinho nunca concede acesso. Em clientes sem esse metadado, a referência funciona como a credencial de editor do MCP comum. Evite compartilhar o histórico e os resultados de ferramentas com terceiros.
