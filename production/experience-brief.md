# Experience brief — HexMap 3D

Data: 2026-08-29  
Branch: `codex/hexmap-3d-product`  
Base: HexMap 10.1.0, contrato visual `1.0.0`

## Resultado pretendido

Adicionar ao HexMap uma visualização tridimensional publicável que torne
estrutura, profundidade e recombinação topológica mais compreensíveis sem
transformar o produto em jogo, paisagem decorativa ou visualização separada.

O antes é uma superfície editorial clara, porém essencialmente plana. O depois
deve permitir perceber hierarquia, tensão entre clusters e consequência de um
movimento antes de confirmar a mutação.

## Perguntas necessárias e respostas recomendadas

| Pergunta | Resposta recomendada | Estado |
| --- | --- | --- |
| Qual é o trabalho principal do 3D? | Compreender estrutura e editar topologia: selecionar, mover, antecipar split/merge e ler relações. | recomendado |
| Por que 3D é necessário? | Para separar três sinais que hoje competem no plano: posição `q/r`, altura semântica e estado transitório de movimento/inserção. | aprovado conceitualmente |
| O 3D substitui o mapa atual? | Não. É um renderer irmão ativado por `2D/3D`; o 2D continua fallback e referência de paridade. | recomendado |
| Qual informação controla altura? | Um único campo configurável. Default: profundidade documental/completude; sem valor, altura neutra. Seleção usa elevação temporária distinta e nunca altera o dado. | decisão proposta |
| A altura pode codificar várias coisas? | Não simultaneamente. O seletor e a legenda devem nomear explicitamente o campo ativo. | recomendado |
| A cena é livre como um mundo 3D? | Não. Câmera ortográfica oblíqua, pan/zoom e rotação limitada e intencional; botão de voltar à planta. | aprovado pela direção |
| O que acontece ao arrastar? | A célula sobe, deixa um ghost no ponto de origem e exibe apenas destinos válidos. A mutação canônica só ocorre ao confirmar. | aprovado pela direção |
| O que é a “membrana” do cluster? | Geometria derivada de membros e adjacency, atualizada de forma determinística; não é simulação física. | recomendado |
| Como o texto aparece? | Títulos, labels, drawer e controles ficam no DOM. O canvas não renderiza parágrafos e não vira fonte semântica. | recomendado |
| Qual é o limite de escala? | Qualidade integral em 48–300 células; 1.000 células com semantic zoom, label budget e qualidade reduzida. Acima disso, 2D/publicação SVG permanece o caminho principal. | alinhado aos limites atuais |
| Que materiais externos podem entrar? | Apenas assets originais ou permissivos, copiados para o bundle, com licença e derivação registradas. Nunca CDN no runtime publicado. | requerido |
| WebGL ou WebGPU? | `WebGLRenderer` na primeira versão publicável; WebGPU só depois de paridade e matriz de browser comprovadas. | recomendado |
| Vanilla Three.js ou R3F? | Vanilla Three.js. O produto existente é DOM/ES modules imperativo e deve ter um único dono do renderer. | recomendado |
| O modo 3D pode depender de rede? | Não. Dependências e assets são empacotados; publicação e workspace continuam local-first. | requerido pelo produto |
| O que acontece sem WebGL ou com asset ausente? | Retorno composto ao renderer 2D, aviso não bloqueante e nenhuma perda de edição. | requerido |
| O mobile é um crop? | Não. Câmera mais alta, label budget menor, bottom sheet e ações de toque autorais. | aprovado no keyframe |
| O que significa “produto final”? | Paridade definida, assets reais, budgets medidos, lifecycle sem vazamento, falhas exercitadas e publicação offline verificada. | gate de release |

## Decisões que não bloqueiam o signature prototype

Três escolhas podem continuar configuráveis enquanto o risco técnico é
validado:

1. nome do campo de elevação padrão;
2. intensidade final da fibra e translucidez da membrana;
3. 3D como opt-in inicial ou preferência persistida por projeto.

Recomendação: usar `completude`/profundidade documental como demonstração,
manter o 3D opt-in durante a aceitação e persistir a preferência apenas depois
de o usuário ativá-la.

## Não objetivos

- terreno, biomas, árvores, edifícios ou avatar;
- free-flight, câmera cinematográfica ou física de jogo;
- bloom, depth of field ou partículas como assinatura;
- texto editorial dentro de texturas;
- fork do schema ou duplicação do workspace;
- runtime que busque modelos, HDRIs ou texturas em terceiros.

## Gate deste brief

**Passa para signature prototype.** A direção e a função do 3D estão claras.
Isso não autoriza chamar o projeto de pronto: assets, performance, mobile real,
acessibilidade e teardown ainda precisam de evidência executável.
