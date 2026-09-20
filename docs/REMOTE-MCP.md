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

## Começar como pessoa

1. Abra `https://hexmap.org-agents.work`.
2. Abra uma pasta, bundle ou mapa local e escolha **Compartilhar**.
3. Informe apenas o nome que aparecerá na colaboração.
4. Crie a sala e guarde a chave de recuperação.
5. Em **Convidar**, gere acesso de edição ou leitura para cada pessoa ou agente.

A pasta original continua local. A sala é uma cópia independente.

## Começar como agente

Adicione o endpoint acima como servidor MCP remoto sem autenticação. O fluxo
mais curto é:

```text
server_info
create_room ou join_room
read_room
apply_command
room_activity
```

`create_room` devolve uma `accessKey`, a URL da sala e uma chave de recuperação.
`join_room` aceita o link completo gerado pela interface ou apenas o token do
convite. Guarde a `accessKey` como segredo: ela representa a identidade do
agente e suas participações.

Antes de qualquer alteração, chame `read_room`. Passe a revisão recebida como
`expectedRevision` em `apply_command`. Se outra pessoa ou agente tiver alterado
a sala, a operação falha com `VERSION_CONFLICT`; leia novamente e reconstrua a
intenção. Nunca repita cegamente uma mutação com argumentos diferentes e o
mesmo `operationId`.

## Ferramentas

| Ferramenta | Efeito |
|---|---|
| `server_info` | Descobre URLs e modo do serviço. |
| `create_room` | Cria uma sala vazia ou publica um projeto canônico. |
| `join_room` | Resgata convite com identidade própria. |
| `list_rooms` | Lista participações da identidade. |
| `read_room` | Lê snapshot, revisão, papel e stamps. |
| `apply_command` | Reserva recursos, confirma comando e transmite a revisão. |
| `create_invite` | Cria convite; exige papel `owner`. |
| `room_activity` | Lê o histórico confirmado de pessoas e agentes. |

Os comandos aceitos por `apply_command` são os mesmos do editor:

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
