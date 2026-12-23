# Serviço hospedado público

O HexMap pode ser usado inteiramente local ou, opcionalmente, como uma sala
colaborativa hospedada. A instância pública oficial é:

```text
Editor: https://hexmap.org-agents.work
Nova sala: https://hexmap.org-agents.work/salas/nova
MCP remoto: https://hexmap.org-agents.work/mcp
```

Não é necessário instalar o projeto nem criar uma conta. A instância pública
pede apenas o nome que será mostrado na sala e aplica limites contra abuso. Ela
é um serviço de melhor esforço mantido pelo projeto, sem SLA ou alta
disponibilidade.

## Trabalhar com seu agente

No editor, escolha **Compartilhar → Agente MCP**. Conecte o cliente do agente a
`https://hexmap.org-agents.work/mcp` e cole o convite em uma conversa privada.
Faça o pedido nessa conversa. Gere um convite por participante.

- **Só ler** permite ao agente consultar o mapa e responder no cliente.
- **Propor mudanças em uma cópia** mantém as alterações em separado. Em
  **Compartilhar**, confira as propostas e escolha o que incorporar.
- **Editar diretamente comigo** permite alterar o mapa compartilhado. Em um
  mapa privado, a primeira publicação cria uma cópia compartilhada.

Quem entra recebe acesso ao mapa inteiro, inclusive às notas e imagens.
Fechar uma revisão mantém os acessos. Abra a cópia e use **Compartilhar →
Ver quem tem acesso** para administrá-los. Guarde a chave de recuperação
separada do convite.

## Escolher entre local e hospedado

Use o modo local quando o mapa deve permanecer somente nos seus arquivos, ser
versionado em Git ou funcionar offline. Use uma sala quando pessoas ou agentes
precisam trabalhar ao mesmo tempo sobre uma cópia compartilhada.

Esses modos não são uma sincronização bidirecional:

```text
pasta ou bundle local -- publicação explícita --> sala hospedada
sala em uma revisão   -- exportação explícita --> nova cópia local
```

O servidor não observa a pasta original. Alterações posteriores na sala não
voltam automaticamente para ela, e alterações locais não entram na sala até
uma nova publicação intencional.

## Criar um mapa no navegador

1. Abra [hexmap.org-agents.work](https://hexmap.org-agents.work).
2. Escolha começar um novo atlas ou abrir um projeto do computador.
3. Use **Compartilhar** e informe o nome que aparecerá na sala.
4. Confirme a criação somente depois de revisar o escopo enviado.
5. Guarde a chave de recuperação fora do navegador.

Na instalação oficial, não existe código de ativação. Uma implantação privada
pode deliberadamente exigir esse código.

## Publicar um mapa local

O editor hospedado aceita as mesmas entradas validadas pelo produto local:

- pasta Markdown/YAML, quando o navegador oferece seleção de diretório;
- bundle portátil `.hexmap.zip`;
- projeto JSON compatível;
- mapa já aberto no navegador.

Abrir o produto diretamente como `file://` continua funcionando, mas esse
contexto não compartilha a sessão segura do domínio hospedado. Para publicar,
abra o endereço oficial e selecione novamente a pasta ou o bundle.

## Convidar pessoas

Em **Participantes e atividade → Convidar**, escolha:

- **Pode editar** para colaboração;
- **Somente leitura** para consulta.

Cada convite é um segredo revogável. O responsável pode revogar participantes,
arquivar a sala, exportar uma revisão ou transferir a responsabilidade com a
chave de recuperação. Não envie a chave de recuperação junto com convites.

Ao mover uma unidade, a pessoa ou agente reserva o elemento durante o gesto. Os
demais veem quem está movendo, um halo de bloqueio e uma sombra do destino. A
posição só se torna definitiva depois da confirmação persistida pelo servidor.

## Conectar um agente

Adicione `https://hexmap.org-agents.work/mcp` como servidor MCP remoto
Streamable HTTP, sem autenticação de transporte. O próprio servidor entrega ao
cliente instruções de composição, concorrência e segurança e expõe ferramentas
para criar, ler, mover, agrupar, relacionar e desenhar mapas.

Para um mapa novo, um pedido suficiente é:

> Use o HexMap para criar uma visualização sobre este tema. Consulte o guia de
> composição, organize territórios e relações, refine a leitura e me entregue
> o link final.

Para uma sala existente, gere um convite de edição na interface e peça:

> Entre nesta sala com o convite, leia a revisão atual e reorganize o mapa sem
> apagar o trabalho existente. Confirme o resultado e me devolva o link.

Alguns clientes mantêm uma cópia do catálogo de ferramentas por conversa.
Depois de adicionar ou atualizar o conector, abra uma conversa nova se as
ferramentas atuais não aparecerem. O contrato completo está em
[`REMOTE-MCP.md`](REMOTE-MCP.md).

## Dados, autoridade e recuperação

- salas ficam no banco e nos backups do operador; não há criptografia ponta a
  ponta;
- o operador da instância pode acessar o conteúdo hospedado;
- `accessKey`, convites e chave de recuperação concedem autoridade e não devem
  aparecer no mapa, em Git, logs ou mensagens públicas;
- revogar acesso impede novas leituras, mas não elimina cópias já exportadas;
- a chave de recuperação é exibida no momento de criação e devolve a
  responsabilidade da sala em outro navegador;
- excluir uma sala não garante remoção imediata de backups ainda dentro da
  janela operacional de retenção.

Consulte [`PRIVACY.md`](PRIVACY.md) e
[`COLLABORATION-SECURITY.md`](COLLABORATION-SECURITY.md) antes de hospedar dados
sensíveis.

## Limites públicos atuais

- público pretendido: 5–20 identidades por sala;
- máximo técnico: 20 identidades e 40 conexões WebSocket por sala;
- até 5 salas novas por hora por fingerprint anonimizada de conexão;
- até 10 salas ativas por identidade;
- sessão expira em até 30 dias ou após 7 dias de inatividade;
- payload MCP de até 8 MiB e criação HTTP de sala de até 16 MiB;
- uma única VPS e um único escritor, sem alta disponibilidade.

## Auto-hospedagem

O servidor faz parte deste repositório e mantém o editor local independente. O
contrato e as variáveis estão em [`COLLABORATION-API.md`](COLLABORATION-API.md),
o procedimento operacional em
[`COLLABORATION-RUNBOOK.md`](COLLABORATION-RUNBOOK.md) e a topologia da instância
oficial em [`COLLABORATION-DEPLOYMENT.md`](COLLABORATION-DEPLOYMENT.md).

Defina `HEXMAP_PUBLIC_ROOM_CREATION=1` para criação aberta ou `0` para exigir
ativações emitidas pelo operador. Não exponha a porta Node diretamente: use TLS,
proxy WebSocket, banco fora da raiz pública e backups consistentes.
