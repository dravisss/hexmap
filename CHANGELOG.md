# Changelog

## Editor web V4

- O índice acompanha a seleção e abre grupos e ideias no painel de leitura.
- Explorar permite investigar relações e comparar novas organizações.
- Ligar aceita clique ou arraste entre ideias e grupos sem painel sobre o mapa.
- Compartilhar reúne pessoas e agentes MCP com leitura, edição e revisão em cópia.
- O editor preserva os rótulos dos hexágonos e oferece edição visual e Markdown.

## Não lançado — colaboração pública e agentes

- reorganizada a navegação do repositório com arquitetura atual, índices locais
  nos diretórios principais e distinção explícita entre fonte, build, operação,
  evidência e histórico;
- adicionada verificação automática de links e pontos de entrada da
  documentação com `npm run test:docs`;
- `collaborate-hexmap` agora documenta as 16 ferramentas públicas, incluindo
  descoberta do servidor, listagem de salas e criação de convites;
- `orchestrate-hexmap` passa a escolher explicitamente entre fluxo local,
  hospedado ou híbrido, com handoff por cópia e sem promessa de sincronização;
- a validação do pacote confronta o catálogo MCP com a skill colaborativa e
  instala as cinco skills a partir de um pacote limpo;
- adicionada colaboração opcional para 5–20 participantes por sala, com
  presença, papéis, convites revogáveis, atividade, exportação por revisão,
  persistência SQLite e recuperação do responsável;
- movimento compartilhado passa a reservar a unidade ao pressionar, mostrar
  responsável e halo aos demais e transmitir uma prévia efêmera do destino;
- criação pública de salas não exige código de ativação na instância oficial;
- projetos locais podem ser publicados como cópias explícitas sem sincronizar
  ou alterar a pasta original;
- disponibilizado MCP remoto em `https://hexmap.org-agents.work/mcp` para
  pessoas e agentes trabalharem na mesma sala;
- ferramentas semânticas permitem criar mapas, editar conteúdo, mover
  unidades, formar territórios, conectar itens, criar leituras, configurar
  eixos, campos, regras visuais e aparência sem reproduzir o schema interno;
- clientes MCP recebem instruções operacionais automaticamente, incluindo
  revisão otimista, separação entre conteúdo, pertencimento, posição, relação e
  aparência e proteção dos segredos de acesso;
- documentação pública passa a distinguir claramente modo local, serviço
  hospedado, integração MCP, auto-hospedagem, privacidade e operação.

## 0.10.2 — 2026-09-19

- substituída integralmente a interface anterior pela nova experiência do HexMap Studio V2, preservando o contrato canônico `1.0.0`;
- unificados edição 2D, superfície 3D real, leitura sem distrações, busca, publicação e navegação responsiva sobre o mesmo estado do projeto;
- o índice do sistema organizacional agora pode ser recolhido no desktop, libera toda a largura do mapa e mantém a preferência no navegador;
- adaptador de compatibilidade passa a preservar JSON, workspaces Markdown, imagens incorporadas e múltiplas leituras com posições e preferências independentes;
- restauradas as superfícies públicas de QA para relatório de roteamento e fallback após perda do contexto WebGL;
- versão e marca consolidadas como HexMap Studio `0.10.2`, inclusive no pacote Python, CLI, MCP, skills e publicação standalone;
- certificação ampliada para a UI V2 com smoke tests de sidebar, 2D, 3D, reader, mobile, round-trip canônico e recuperação segura do WebGL;

- corrigida a ordem de navegação: comandos globais agora vêm antes das dezenas de elementos do canvas;
- em projeto vazio, “Adicionar conceito” agora prepara e foca o canvas sem criar acidentalmente um hexágono sob o próprio botão;
- drawer, busca, ajuda e tabs receberam entrada, retorno e navegação por teclado previsíveis;
- Busca e Configurações voltaram a ser alcançáveis no menu de overflow mobile;
- o mapa 2D preserva o item selecionado ao abrir o drawer; a cena 3D reserva espaço em desktop largo e, em larguras intermediárias, posiciona o drawer no lado oposto ao item acionado;
- onboarding rolável mantém uma decisão primária visível em telas baixas;
- a dica de gesto deixa de ocupar o canvas depois do primeiro uso;
- títulos curtos de cluster preservam a posição superior preferencial;
- a captura determinística passou a localizar Chromium ou Chrome também no macOS;
- smoke visual ampliado para foco, Escape, tabs, contexto 2D/3D, 920 px, mobile 390 px e ações antes inacessíveis.
- chrome intermediário sem colisão entre `601–680 px`, com gate sobre os filhos visíveis do cabeçalho;
- telas estreitas ou baixas usam enquadramento focal em vez de um overview cortado;
- no 3D horizontal baixo, Busca reenquadra o território escolhido e os rótulos fora de foco deixam a ordem assistiva;
- Projeto, Busca, Configurações, Ajuda, ferramentas e drawer passaram a anunciar estado e contexto dinâmicos;
- recovery agora tem contraprova real de restaurar, persistir e descartar em origem de navegador normal.

- três leituras sobre a mesma gramática: Territórios, Mosaico e Eixos;
- contornos de clusters opcionais, sem acoplar proximidade e pertencimento;
- relações entre hexágonos e clusters, com caminhos por bordas adjacentes;
- Markdown comum sem frontmatter obrigatório e wikilinks opcionais;
- múltiplas leituras do mesmo corpus sem duplicar os arquivos Markdown;
- templates orientados a sistema, jornada e biblioteca;
- publicação HTML e SVG acessível diretamente na interface;
- contratos, schema, migração, CLI, MCP e skills atualizados de ponta a ponta.

## 10.1.0 — 2026-08-29

- consolidada a plataforma universal local-first com CLI headless, MCP stdio,
  quatro Agent Skills, schemas e workspace Markdown/YAML;
- adicionados presets de composição, semantic LOD, routing e auditoria visual;
- pacote Python instalável e preview HTML autocontido;
- gates de release público, checksums, CI multiplataforma e hardening do
  servidor local.

## Antes de 10.1.0

As mudanças históricas estão preservadas no histórico Git. Consulte o commit
correspondente para a evidência de cada marco visual e de plataforma.
