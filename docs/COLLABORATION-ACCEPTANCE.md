# Aceite da colaboração opcional — 20 de setembro de 2026

## Veredito

**Aprovado para o piloto de 5–20 pessoas**, com o limite operacional de uma única VPS explicitado abaixo. O fluxo real, a persistência, a recuperação, o isolamento e a carga de referência passaram; a meta proposta de p95 abaixo de 500 ms foi atingida no soak integral.

O modo local permanece independente: abrir, editar, salvar pasta, importar/exportar pacote e publicar não exige nem contata o serviço colaborativo. Uma sala é uma cópia explícita e separada, criada somente depois da confirmação de escopo.

## Confronto com o repositório real

A auditoria E0 identificou três incompatibilidades relevantes com a proposta inicial: o editor atual usa um estado V2 mais rico que o artefato citado pela especificação; movimento e demais mutações eram handlers locais, não comandos semânticos; e o checkout não tinha backend, autenticação ou persistência remota. A implementação preservou o núcleo, os renderers e os serializadores existentes, introduziu comandos/effects puros e adicionou colaboração como adaptador opcional. Detalhes e inventário estão em `docs/COLLABORATION-E0.md`.

## Evidência por etapa

| Etapa | Evidência executada | Resultado |
|---|---|---|
| E0 | inventário do checkout, Git, mutações, formatos, testes e riscos | aprovado |
| E1 | comando com `viewId` explícito; equivalência incremental; 2D/3D e eixos | aprovado |
| E2 | duas sessões, reserva antecipada e visível ao pressionar, prévia remota do destino, recusa do segundo arraste, SQLite, recibo idempotente e reinício | aprovado |
| E3 | `project.mutate` cobre conteúdo, relações, grupos, anotações, views e assets; lote transacional | aprovado |
| E4 | ativação, convites, participantes, drafts, estados, atividade e exportação por revisão | aprovado |
| E5 | undo condicionado, resync/catch-up, recuperação, CSP/CSRF/origin, quotas e histórico corrompido | aprovado |
| E6 | staging e produção TLS/WS, serviço dedicado, restauração e backup R2 cifrado | aprovado |
| E7 | carga, hashes canônicos, três motores e regressão visual | aprovado |
| E8 | criação pública, publicação de pasta, prévia remota de arraste e autoria semântica completa por MCP | aprovado |

## Aceite público e MCP semântico

A instância oficial foi promovida com criação pública sem código de ativação. O
fluxo externo abriu projetos locais, criou salas, conectou dois navegadores,
confirmou sincronização, undo/redo, exportação por revisão e preservação do
rascunho local. A reserva visual e a prévia remota do arraste foram exercitadas
separadamente.

O MCP público expõe 16 ferramentas e instruções de servidor. Em staging e
produção, um agente criou um mapa e avançou até a revisão 9 usando
`get_map_guide`, `create_map`, `edit_map`, `organize_territory`, `move_units`,
`connect_items` e `design_map`. O resultado confirmou quatro unidades, dois
territórios, uma relação, anotação, campo, regra visual, duas leituras e estilo
por leitura. Leitor foi impedido de escrever e uma revisão desatualizada recebeu
`VERSION_CONFLICT` nos testes de integração.

## Matriz P0

- **Local e escopo:** pacote/pasta seguem funcionando sem servidor; após ativação, a escolha de pasta ou bundle local precede a criação; browser flow importa um JSON do computador e confirma que o rascunho local não é substituído pela sala; criação usa chave idempotente.
- **Isolamento e autorização:** leitor não escreve; outra sala retorna 403; exportação temporária é vinculada ao principal; revogação fecha o WebSocket e corta leituras seguintes.
- **Concorrência e estrutura:** recursos semânticos, stamps e leases protegem o mesmo elemento; a reserva começa no pressionar e aparece com halo, nome e responsável nos demais navegadores; durante o gesto, uma sombra efêmera mostra o destino sem criar revisão; o segundo arraste é bloqueado sem impedir leitura; elementos distintos confirmam em lote; efeitos estruturais são atômicos; auto-group continua opt-in.
- **Views e eixos:** movimento exige `viewId`; posições por leitura e campos ligados a eixos são versionados no mesmo comando.
- **Histórico e rede:** recibo repetido não duplica revisão; undo alheio/incompatível é recusado; lacuna força resync; snapshot que envelhece durante download recebe catch-up incremental; crash do processo foi seguido de reconexão e continuidade em dois navegadores.
- **Persistência:** operação confirmada sobrevive a reinício; snapshot adulterado e replay incompleto falham fechados; quota de histórico bloqueia escrita com 507 mantendo leitura; backup restaurado troca a época da sala.
- **Segurança:** origem, Fetch Metadata, CSRF, cookies, CSP, HTML inerte, ZIP adversarial, frame excessivo e schema fechado foram exercitados; dependências têm zero vulnerabilidades conhecidas no `npm audit` executado.
- **Portabilidade e operação:** exportação de revisão fixa reabre localmente; IDs, Markdown, views, assets e extensões têm round-trip; TLS/WS externo, serviço loopback, usuário dedicado, backup horário fora do host e restore foram verificados.
- **Agentes:** servidor MCP ensina o fluxo na inicialização; ferramentas semânticas compartilham autorização, revisão, leases, efeitos, histórico e broadcast com a interface humana.

## Capacidade medida

Host: 8 vCPU ARM Neoverse-N1, 16 GiB RAM, SQLite WAL com `synchronous=FULL`, Node.js 24.21.0. Perfil: 500 notas, 1.000 relações, 5 views e 5.589.528 bytes; 20 identidades, 5 abas adicionais, 20 comandos persistentes/s e presença enviada a até 10 Hz/conexão. O servidor degrada presença para uma amostra/s em salas grandes antes de consultar sessão/participação, priorizando trabalho confirmado.

Ensaio curto calibrado a 150 ms de RTT: 200/200 comandos, p50 278 ms, p95 335 ms, zero erro/gap e um único hash entre os 25 clientes e o servidor.

Ensaio adversarial de 2 minutos: 2.420 operações, cliente lento, desconexão/resync e burst de 20 mutações estruturais; zero erro/gap e um único hash final. O p95 agregado foi 765 ms porque o burst pesado ocupou mais de 5% dessa amostra curta; por isso ele não substitui o soak de capacidade.

Soak de 30 minutos calibrado a 150 ms de RTT: 36.020/36.020 operações aceitas (36.000 simples + burst estrutural de 20), zero erro e zero lacuna, 20,01 comandos/s, p50 276 ms, p95 349 ms e máximo 11,9 s durante a rajada estrutural. Cliente lento retomou, aba desconectada resincronizou e 25 conexões terminaram na revisão 36.020 com o mesmo hash canônico. O serviço não reiniciou; o pico transitório de memória foi 648 MB, recuando depois do burst. O banco íntegro terminou com 77 MB + WAL estável de 12 MB e quatro snapshots retidos (inicial + três recentes).

## Navegadores e custo visual

O fluxo completo passou em Chromium, Firefox e WebKit: escolha de projeto local, entrada por convite, reserva visível no pressionar, halo e nome em tamanho de tela, sombra remota do destino em 2D, recusa do segundo arraste, texto, navegação, movimento 2D, convergência, undo/redo, pacote por revisão e rascunho local intacto. Em Chromium, a mesma prévia remota também foi verificada sobre a projeção 3D; a prova separada de 3D continua cobrindo fallback de contexto WebGL.

Com o mesmo mapa de referência, máquina, viewport e câmera, 5 segundos de zoom/render 3D forçado produziram mediana de 33,4 ms local e 33,4 ms em sala, 118 frames em cada modo: regressão medida de 0%, abaixo do teto de 15%.

## Recuperação e operação

- restart preservou revisão confirmada e duas sessões de navegador retomaram edição;
- backup SQLite consistente foi enviado cifrado ao Cloudflare R2;
- download independente teve SHA-256 conferido, restaurou em outro banco e passou no doctor;
- timer horário mantém aproximadamente 24 horários, 7 diários e 4 semanais;
- produção e staging usam bancos, portas e symlinks de release separados.

## Limites honestos do piloto

- Uma única VPS e um único escritor: backup e restore estão demonstrados, alta disponibilidade não.
- A rota externa observada a partir do Mac tinha RTT-base de cerca de 205 ms e, sob a mesma carga sintética, p95 próximo de 1 s. A meta de 500 ms foi atingida no host com RTT total calibrado em 150 ms; geografias reais precisam ser acompanhadas.
- Presença em salas com dez ou mais conexões é deliberadamente amostrada a 1 Hz; comandos, drafts e salvamento têm prioridade.
- Seleção nativa de pasta varia por navegador; participação em sala e pacote não dependem dessa API. WebGL mantém fallback 2D.
- ENOSPC físico não foi provocado no disco compartilhado da VPS; o equivalente seguro exercitado foi a quota de histórico, que preserva leitura/exportação ao bloquear novas escritas.
- Leitor de tela e toque físico não foram certificados nesta rodada; semântica HTML, foco, teclado e viewport mobile passaram nas automações existentes.

## Comandos de verificação

```sh
npm test
npm run test:server
npm run test:collaboration-browser
HEXMAP_BROWSER=firefox npm run test:collaboration-browser
HEXMAP_BROWSER=webkit npm run test:collaboration-browser
HEXMAP_TEST_RESTART=1 npm run test:collaboration-browser
python3 tests/server/visual_regression.py
npm run validate
npm run release:build && npm run release:check
npm audit --audit-level=high
```
