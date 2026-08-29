# Brief para task independente — Luna

Modelo pretendido: `gpt-5.6-luna` (task do Codex, não subagent).  
Base: branch `codex/hexmap-3d-product`.  
Modo: read-only sobre código e escrita limitada a um diretório próprio de
evidência visual, se a task for criada.

## Prompt

Leia integralmente `production/README.md`, `production/creative-direction.md`,
`production/architecture.md`, `production/asset-ledger.md` e
`production/performance-budget.md`. A direção “Trama relacional viva” já foi
aprovada pelo usuário; não reabra a escolha estética e não proponha uma direção
genérica alternativa.

Faça uma contraprova visual independente dos keyframes desktop e mobile. Gere
somente imagens que respondam a riscos concretos:

1. rest state desktop com altura neutra e legenda de um único campo;
2. midpoint de drag com origem, destino válido e relação transitória;
3. destino inválido/cancel claramente legíveis sem depender de vermelho;
4. mobile em rest e mobile com bottom sheet/confirm move;
5. reduced-motion keyframe estático.

Use como referência visual primária
`production/evidence/mockups/route-c-user-approved-desktop.png` e como contrato
mobile `production/evidence/mockups/route-c-relational-fabric-mobile.png`.

Regras: preserve a identidade atual do HexMap; texto e controles parecem DOM;
sem terreno, biomas, árvores, água, jogo, neon, partículas, bloom, DOF,
glassmorphism excessivo, logos, watermarks ou nomes de estilo dentro das
imagens. Não altere código de produto. Registre para cada imagem o estado, o
risco testado, o prompt e uma crítica honesta. Uma imagem bonita que não prova
o estado deve ser rejeitada.

Entregue um relatório curto com `keep / revise / reject` por keyframe e aponte
qualquer impossibilidade material, mobile ou de contraste observada.

## Observação operacional

Este arquivo prepara o handoff. A task não foi despachada nesta sessão porque a
ferramenta de criação de tasks do app não estava disponível no conjunto de
ferramentas ativo.
