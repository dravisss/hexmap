# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Pessoas e equipes que organizam conhecimento, investigação e sistemas complexos em mapas hexagonais locais. Trabalham com notas Markdown próprias e precisam alternar entre composição espacial, leitura editorial e relações explícitas sem entregar o corpus a um serviço remoto.

## Product Purpose

HexMap Studio transforma uma pasta comum de Markdown e YAML em um atlas visual editável. O sucesso é permitir que o mesmo corpus seja organizado, relacionado, lido, publicado e operado por pessoas ou agentes sem duplicar conteúdo nem abandonar arquivos portáteis.

## Positioning

O produto separa quatro dimensões que outras ferramentas frequentemente confundem: conteúdo canônico, pertencimento semântico, posição espacial e relações explícitas. Diferentes leituras compartilham o mesmo corpus, enquanto o mapa continua local-first e inspecionável no filesystem.

## Operating Context

- O trabalho cotidiano acontece no editor 2D ou 3D, com busca global, inspeção, edição Markdown, campos, relações, agrupamento e múltiplas leituras.
- Projetos canônicos usam `hexmap.yaml`, notas `*.md`, `.hexmap/map.json`, `.hexmap/views/*.json` e assets locais.
- Pastas conectadas, bundles portáteis, JSON legado, publicação HTML/SVG, CLI, MCP e automação compartilham o contrato público atual.
- Apresentação e publicação são somente leitura; gravações locais verificam conflitos e falham de forma conservadora.

## Capabilities and Constraints

- O contrato atual de dados e workspace é canônico. A nova interface deve adaptar-se a ele, não substituí-lo pelo modelo interno da UI V2.
- A versão pública permanece na linhagem `0.10`; esta integração corresponde a `0.10.2` até uma decisão posterior de release.
- Preservar MCP, CLI Python, pacote PyPI, HTML autocontido, publicação, exportação, migrações e gates de segurança/release.
- Preservar Markdown/YAML como fontes canônicas, funcionamento sem banco, login, telemetria ou backend obrigatório, e ausência de dependências remotas em runtime.
- A interface pode usar `unidades`, `territórios` e `leituras`; nomes técnicos existentes como `hexagon`, `cluster` e `view` permanecem compatíveis em contratos e APIs.
- O 3D é uma projeção do mesmo estado canônico. Câmera, malhas, sombras e prévias não podem alterar conteúdo ou relações implicitamente.
- Em novos mapas, mover uma unidade para dentro da membrana ou para uma célula adjacente a um território atualiza seu pertencimento; afastá-la a desvincula. A opção pode ser desmarcada para fixar os grupos. Mover um território inteiro preserva sua identidade e nunca funde territórios vizinhos automaticamente.
- Conexões distinguem hexágonos de territórios e ancoram na borda correspondente. Soltar conclui movimentos em 2D e 3D, com cancelamento durante o arraste e Desfazer atômico de posição e pertencimento.
- A UI V2 em `apps/studio/src/` é a referência visual e interacional aprovada,
  especialmente para materialidade, câmera e tipografia 3D.

## Brand Commitments

- Nome público: **HexMap Studio**.
- Linguagem editorial, precisa e serena; evitar metáforas de jogo que alterem o significado do conhecimento.
- A nova experiência visual deve preservar o papel claro, a tinta escura, os acentos minerais, a hierarquia editorial e a sensação de atlas/caderno da V2.
- A V2 pode substituir a interface atual desde que todo comportamento funcional relevante seja preservado.

## Base de verificação

- Demonstração canônica e fixtures do repositório atual.
- Contratos públicos em `contracts/`, documentação de arquitetura e suítes
  JavaScript/Python ativas.

## Product Principles

1. O conteúdo pertence ao usuário e permanece legível fora do aplicativo.
2. Aparência nunca deve reescrever silenciosamente semântica ou conteúdo.
3. Toda mutação estrutural deve ser explícita, reversível e verificável.
4. A interface recua para que o atlas e a leitura ocupem o centro da experiência.
5. Compatibilidade e segurança fazem parte da experiência, não são uma etapa posterior.

## Accessibility & Inclusion

Teclado, foco visível, redução de movimento, alto contraste, leitura DOM equivalente ao WebGL e layouts responsivos são critérios de aceite. Validação automatizada não substitui testes futuros com leitores de tela, GPU física, Safari/Firefox e dispositivos móveis reais.
