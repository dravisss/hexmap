---
name: HexMap Studio
description: Um atlas editorial local-first para organizar conhecimento em unidades, territórios e leituras.
colors:
  ink: "#302c29"
  paper: "#f7f2e9"
  paper-raised: "#fffdf8"
  paper-header: "#fbf8f1"
  line: "#ded5c8"
  muted: "#9a8c7c"
  bronze: "#987957"
  success: "#98a17b"
typography:
  display:
    fontFamily: "Georgia, 'Times New Roman', serif"
    fontSize: "27px"
    fontWeight: 400
    lineHeight: 1.16
    letterSpacing: "-0.03em"
  headline:
    fontFamily: "Georgia, 'Times New Roman', serif"
    fontSize: "17px"
    fontWeight: 400
    lineHeight: 1
    letterSpacing: "-0.02em"
  body:
    fontFamily: "Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif"
    fontSize: "11px"
    fontWeight: 400
    lineHeight: 1.65
  label:
    fontFamily: "system-ui, -apple-system, sans-serif"
    fontSize: "9px"
    fontWeight: 700
    lineHeight: 1.2
    letterSpacing: "0.12em"
rounded:
  control: "7px"
  panel: "12px"
  drawer: "23px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "16px"
  lg: "24px"
components:
  button-primary:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.paper-raised}"
    rounded: "{rounded.control}"
    height: "40px"
    padding: "0 16px"
  field:
    backgroundColor: "{colors.paper-raised}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    height: "40px"
    padding: "0 12px"
---

# Design System: HexMap Studio

## Overview

**Creative North Star: "O Atlas de Pesquisa Vivo"**

HexMap Studio combina a calma tátil de um caderno de investigação com a precisão espacial de uma ferramenta de sistemas. O mapa é sempre o objeto principal; a interface forma uma moldura editorial discreta ao redor dele, sem transformar a experiência em um painel SaaS genérico.

A densidade é deliberada, mas hierárquica: identidade e busca ficam no alto, o índice territorial ocupa a margem, e edição ou leitura aparecem apenas quando solicitadas. O 2D funciona como prancha cartográfica; o 3D, como outra projeção do mesmo contrato canônico.

**Key Characteristics:**

- Papel quente, tinta escura e divisórias de baixo contraste.
- Serif editorial para nomes e leitura; sans-serif compacta para operação.
- Cor pertence aos territórios, não ao chrome global.
- Controles recuam visualmente até receberem foco, seleção ou contexto.
- Estados 2D e 3D preservam o mesmo conteúdo e as mesmas ações.

## Colors

A paleta usa neutros quentes como campo e reserva cromia para estrutura semântica do mapa.

### Primary

- **Tinta editorial:** ação primária, texto de maior contraste e estados selecionados.
- **Bronze de arquivo:** linhas ativas, pequenas ênfases e sinais de navegação.

### Neutral

- **Papel do atlas:** campo contínuo do canvas.
- **Papel elevado:** controles, cartões e superfícies temporárias.
- **Linha de encadernação:** divisores e bordas silenciosas.
- **Grafite apagado:** metadados e texto secundário.

### Named Rules

**The Territory Owns Color Rule.** A cor expressiva identifica territórios e relações; o chrome permanece majoritariamente neutro.

## Typography

**Display Font:** Georgia (com Times New Roman e serif como fallback)  
**Body Font:** Inter (com -apple-system, BlinkMacSystemFont, Segoe UI e sans-serif como fallbacks)

**Character:** a serif dá autoridade editorial a títulos, unidades e leitura longa. Inter é a voz operacional original da UI V2 entregue e reduz ruído em comandos, estados e metadados.

### Hierarchy

- **Display:** peso regular, compacto e balanceado; reservado à identidade do atlas e títulos de leitura.
- **Headline:** nomes do produto, territórios e unidades; nunca imita uma interface corporativa pesada.
- **Body:** texto operacional e descritivo com entrelinha generosa.
- **Label:** metadados curtos, contagens e estados; deve permanecer legível, nunca decorativo.

### Named Rules

**The Two Voices Rule.** Serif nomeia e explica; sans-serif orienta e executa.

## Layout

No desktop amplo, a moldura é composta por cabeçalho de 68px, índice lateral de 247px, faixa de layout de 72px e status inferior de 31px. O canvas continua sendo uma superfície global por baixo dessa moldura, e o enquadramento reserva as áreas ocupadas para que territórios não sejam escondidos.

Abaixo de 1180px, o índice vira painel invocável. Abaixo de 820px, cabeçalho e faixa de layout compactam, a busca vira ícone e a barra de ferramentas ocupa o rodapé. Em paisagem baixa, ferramentas não essenciais somem para proteger o mapa. O modo focal apresenta um território por vez; o modo overview preserva a topologia completa.

## Elevation & Depth

O sistema é plano por padrão. Bordas tonais separam a moldura; sombras ambientes aparecem apenas em superfícies flutuantes, como drawer, busca, toast e controles de câmera. O 3D fornece profundidade ao mapa sem transformar o chrome em material tridimensional.

### Shadow Vocabulary

- **Painel flutuante:** sombra ampla e difusa para separar drawer e menus do mapa.
- **Controle contextual:** sombra curta e leve para ferramentas ou câmera acima do canvas.

**The Flat Frame Rule.** Cabeçalho, índice e status usam linha e contraste tonal; sombra é reservada a conteúdo temporariamente elevado.

## Shapes

Controles operacionais usam cantos discretos de 7–12px. Drawers usam 23px para se distinguir como superfície de leitura. Hexágonos, contornos territoriais e o símbolo concêntrico da marca são a geometria proprietária; círculos genéricos não substituem essa linguagem.

## Components

### Buttons

- **Shape:** retângulo suavemente arredondado (7–8px).
- **Primary:** tinta editorial sobre papel claro, altura de 40px.
- **Hover / Focus:** contraste tonal ou contorno visível; foco nunca depende só de cor.
- **Ghost:** transparente em repouso, recebe papel elevado no hover ou seleção.

### Chips

- **Style:** pílulas pequenas, neutras e bordadas; usadas para tags e metadados, não para ações primárias.

### Cards / Containers

- **Corner Style:** 12px para controles agrupados e 23px para drawers.
- **Background:** papel elevado sobre papel do atlas.
- **Shadow Strategy:** somente quando a superfície flutua.
- **Border:** linha quente de baixo contraste.

### Inputs / Fields

- **Style:** papel elevado, borda fina e raio de 7–12px.
- **Focus:** contorno perceptível, com rótulo e valor ainda legíveis em forced colors.

### Navigation

O índice usa uma lista editorial numerada, uma barra cromática do território, título e contagem. O item ativo ganha fundo tonal, sem uma caixa pesada. Em telas menores, o índice se torna painel lateral e mantém a mesma ordem semântica.

### Hexagonal Map

Unidades preservam forma, rótulo e pertencimento em 2D e 3D. Territórios usam contorno e cor próprios; relações ficam abaixo dos nós e mantêm rótulos pequenos. A densidade reduz detalhes progressivamente, sem mudar o dado canônico.

## Do's and Don'ts

### Do:

- **Do** manter o mapa como maior massa visual da tela.
- **Do** usar cor para comunicar pertencimento territorial e seleção.
- **Do** preservar ações, foco, zoom, atalhos e contexto ao alternar 2D/3D.
- **Do** tratar Markdown e arquivos locais como fonte visível e portátil.

### Don't:

- **Don't** transformar o atlas em dashboard de cartões ou métricas.
- **Don't** adicionar gradientes decorativos, vidro excessivo ou cromia de produto ao chrome.
- **Don't** introduzir uma segunda taxonomia de dados só para atender uma tela.
- **Don't** esconder territórios, seleção ou ações contextuais sob a moldura responsiva.
