# Colaboração HexMap — contrato operacional V1

O editor local permanece o produto canônico. Uma sala é uma cópia explícita e independente, servida pelo mesmo núcleo de domínio. O serviço nunca observa nem sincroniza a pasta original.

## Do projeto local para uma sala

O endereço hospedado é a ponte de publicação. Na instalação pública, `/salas/nova` pede apenas o nome da pessoa; instalações privadas ainda podem exigir ativação. Em seguida a pessoa escolhe uma pasta local, um bundle/JSON do computador ou, explicitamente, o mapa já aberto. O navegador lê e valida o projeto com os mesmos adaptadores locais; somente ao confirmar **Criar sala** envia a representação serializada ao serviço.

Abrir o editor como `file://` continua plenamente suportado para trabalho local, mas essa origem não recebe nem reutiliza o cookie seguro do serviço. Para compartilhar um projeto criado ali, abra `https://hexmap.org-agents.work`, escolha a pasta ou o bundle e crie a sala. A pasta original não é sincronizada depois disso; exportar uma revisão produz novamente uma cópia local independente.

## Estados e autoridade

- `RoomAdapter` só avança o estado confirmado ao receber `command.accepted`.
- O servidor resolve sessão, participação e papel; `actorId` nunca vem do cliente.
- Todo comando persistente exige `roomEpoch`, condições de recursos e uma reserva válida.
- A revisão é global, mas conflitos e undo usam stamps por recurso/aspecto.
- Presença, prévia de arraste, câmera, projeção e leitura corrente são efêmeras ou locais.
- O pacote exportado é fixado numa revisão e volta a ser uma cópia local independente.

Os JSON Schemas versionados estão em `shared/contracts/protocol/`. Propriedades adicionais são rejeitadas. O catálogo de efeitos persistentes está fechado em `apps/studio/src/commands.js`.

## HTTP

Rotas públicas de página: `/`, `/salas`, `/salas/nova`, `/entrar`, `/acesso` e `/salas/:roomId`. Rotas desconhecidas sob `/api/` retornam JSON, nunca o shell HTML.

As rotas de API implementadas em `/api/v1` cobrem sessão/logout, identidade pública ou ativação privada de criador, inspeção e resgate de convite, lista/criação/metadados de sala, snapshots, replay, recibos, participantes, atividade, candidato a undo, convites/revogação, papéis/revogação, saída, arquivamento/reabertura/exclusão, recuperação do responsável e exportação em revisão.

Mutações autenticadas exigem cookie de sessão, `Origin` permitido, JSON e `X-Hexmap-CSRF`. Resgates verificam origem e aceitam o segredo somente no corpo. Em produção o cookie é `__Host-hexmap_session; Secure; HttpOnly; SameSite=Lax; Path=/`.

## MCP remoto

`POST https://hexmap.org-agents.work/mcp` oferece Streamable HTTP MCP
`2026-07-28`, com fallback stateless para clientes `2025`. O transporte não
exige autenticação; ferramentas de sala exigem a `accessKey` opaca emitida por
`create_room` ou `join_room`. Isso permite configurar o endpoint diretamente em
Claude, ChatGPT ou outro cliente, mantendo autorização e papel por participação.

Ferramentas: `server_info`, `get_map_guide`, `create_room`, `create_map`,
`build_room_map`, `edit_map`, `move_units`, `organize_territory`,
`connect_items`, `design_map`, `join_room`, `list_rooms`, `read_room`,
`apply_command`, `create_invite`, `room_activity`, `create_canvas` e `open_canvas`. `create_map` é o caminho
principal para gerar um mapa a partir de conteúdo semântico; `build_room_map`
faz o mesmo numa sala vazia recebida por convite, sem sobrescrever conteúdo
existente. As ferramentas semânticas posteriores separam conteúdo, posição,
pertencimento, relação e aparência sem exigir que o agente conheça efeitos
internos.

O resultado de `initialize` inclui instruções operacionais sobre escolha de
ferramenta, revisão otimista, composição visual, segredos e independência do
workspace local. Elas tornam o endpoint utilizável por clientes genéricos sem
depender da instalação da skill do repositório.

Toda ferramenta de escrita exige `expectedRevision`. As ferramentas semânticas
geram comandos canônicos validados; `apply_command` permanece como escape hatch
de baixo nível. A execução adquire leases no mesmo
`LeaseManager`, usa `RoomService.submitCommand` e publica `command.accepted` nas
conexões WebSocket da sala. Pessoa e agente, portanto, compartilham o mesmo
histórico, conflito, persistência e broadcast. Veja `docs/REMOTE-MCP.md`.

## WebSocket

Endpoint: `/api/v1/rooms/:roomId/ws`.

Sequência de abertura: `hello` → `welcome` + `sync.plan` → download autenticado do snapshot → `sync.ready` → `room.changed`. Enquanto a sincronização não termina, escrita é recusada.

Mensagens de cliente implementadas: `hello`, `sync.ready`, `command.submit`, `undo.submit`, `lease.acquire`, `lease.renew`, `lease.release`, `presence.update` e `drag.preview`. Mensagens confirmadas carregam efeitos com IDs, revisão e stamps; inversos nunca são enviados ao navegador.

Ao pressionar uma unidade para movê-la, o cliente adquire a reserva antes de publicar o arraste. O servidor publica `lease.changed` com apenas `actorId`, nome, cor, recursos e expiração — nunca a prova da reserva. Outros clientes marcam a unidade com halo e identificação persistentes na tela, continuam podendo selecioná-la para leitura e não iniciam outro arraste. A reserva é renovada durante o gesto ou a confirmação 3D e liberada ao confirmar, cancelar, soltar sem movimento ou desconectar.

Durante o gesto, `drag.preview` leva somente leitura, projeção, IDs, sequência, deslocamento e a prova da reserva. O servidor valida que a mesma conexão possui todos os recursos, deriva identidade/nome/cor da sessão e retransmite uma sombra de destino aos demais participantes. A prévia não cria revisão, operação, snapshot ou escrita SQLite; o original permanece no lugar até `command.accepted`. Clientes removem a sombra ao liberar a reserva, desconectar ou após 1,5 segundo sem atualização.

Em reconexão, o cliente baixa o snapshot atual e consulta recibos de operações que já tinham sido enviadas. Uma tentativa sem recibo é encerrada como `RETRY_REQUIRED`; ela não é reenviada cegamente.

## Limites V1

- 20 identidades, 2 conexões por identidade e 40 conexões por sala.
- reserva por elemento: 30 segundos; renovação ativa a cada 10 segundos;
- frame WebSocket: 16 MiB, sem compressão;
- 40 mensagens por segundo por conexão;
- prévia de arraste: até 12,5 Hz por conexão abaixo de 10 participantes e 5 Hz a partir de 10; frames efêmeros podem ser descartados sob backpressure;
- replay HTTP: até 500 eventos e 2 MiB por resposta;
- histórico: 512 MiB por sala; ao atingir o teto a sala preserva leitura/exportação e pausa escrita;
- snapshots: inicial e os três mais recentes; um novo snapshot é materializado a cada 100 revisões ou 60 segundos com mudanças;
- exportação temporária: uma hora na implementação atual.
- criação pública: 5 salas por hora por fingerprint anonimizada de conexão e 10 salas ativas por identidade;
- payload MCP: 8 MiB; criação HTTP de sala: 16 MiB.

## CLI

```sh
npm run server:doctor
npm run server:grant
npm run server:backup -- /caminho/backup.sqlite
npm run server:restore -- /caminho/backup.sqlite /novo/caminho/restaurado.sqlite
```

`restore` exige destino inexistente, verifica integridade e muda a época de todas as salas restauradas.
