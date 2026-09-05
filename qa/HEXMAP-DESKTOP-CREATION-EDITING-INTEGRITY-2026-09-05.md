# HexMap Desktop — integridade de criação e edição

Data: 2026-09-05
Base auditada: `fd2c09b`
Escopo desta rodada: desktop `1440×900`, com mouse e teclado. O pacote mantém as regressões legadas de outros viewports, mas nenhuma decisão ou correção nova foi orientada a mobile.

## Veredito

**ACCEPT.** Não restou P0/P1 reproduzível nos fluxos desktop cobertos de novo projeto, primeira criação, edição textual, campos personalizados e ajustes contínuos de aparência. O browser smoke completo terminou com `errors: []`.

## Falhas reproduzidas e corrigidas

### P1 — “Cancelar” iniciava a demonstração e substituía o mapa

- Ao abrir **Projeto → Novo projeto**, o rodapé ganhava aparência de cancelamento, mas continuava executando `startProject('demo')`.
- O botão agora distingue primeira abertura de criação deliberada: na criação ele apenas fecha o modal e preserva título, hexágonos e relações.
- Um projeto iniciado continua reversível por **Desfazer**, e o toast comunica isso.
- Um workspace com mudanças não exportadas bloqueia também **Novo projeto**, mantendo a proteção local-first.

### P1 — Escape podia fechar o drawer antes de registrar a edição

- Título, resumo e Markdown dependiam de `change`; fechar o drawer por teclado podia remover o controle antes do commit.
- Em campos textuais, **Escape** agora desfoca primeiro, dispara o commit e só então fecha o drawer.
- `select` preserva o comportamento nativo de Escape.
- A alteração confirmada continua reversível por **Desfazer**.

### P1 — controles contínuos não tinham histórico confiável

- Largura/tamanho de anotações eram mutados apenas em `input`, sem snapshot de histórico.
- Overlay de imagem só iniciava snapshot por ponteiro; ajustes pelas setas do teclado ficavam fora de Desfazer.
- Todos agora iniciam uma sessão por foco, ponteiro ou input, exibem o valor atual e registram uma única entrada de histórico ao concluir.

### P2 — projeto vazio anunciava `H`, mas o painel bloqueava o canvas

- O atalho e a toolbar ativavam a ferramenta, porém o empty state continuava na frente do canvas.
- Armar **Hexágono** ou **Texto** esconde o painel e leva o foco ao workspace; **Escape** volta a Mover e restaura o empty state se nada foi criado.

### P2 — formulário de campo dependia de placeholders e expunha opções irrelevantes

- Nome e tipo agora possuem rótulos explícitos.
- Opções aparecem somente para seleção simples ou múltipla.
- O formulário aceita **Enter**, exige ao menos uma opção nos tipos correspondentes e conserva o fluxo normal de foco.
- Excluir um campo identifica o campo, conta valores apagados, explica Desfazer e restaura definição mais valores no undo.

### P2 — títulos padrão não refletiam o template escolhido

- O nome opcional começava preenchido e impedia os defaults específicos.
- O campo agora começa vazio, com exemplo apenas como placeholder.
- Jornada, biblioteca, sistema e demonstração recebem títulos próprios; um nome digitado pelo usuário continua tendo precedência.
- Iniciar qualquer projeto normaliza ferramenta, conexão pendente, apresentação, busca e leitura para um estado desktop previsível.

## Contraprovas desktop

- Abrir Novo projeto, verificar **Cancelar**, deixar o nome vazio e cancelar: mapa original preservado.
- Criar Jornada sem nome: título `Jornada e caminhos`, 6 hexágonos, 5 relações, ferramenta Mover e aviso de Desfazer.
- Desfazer substituição: título, contagem de hexágonos e relações originais restaurados.
- Criar projeto vazio com nome próprio; `H` arma o canvas e `Escape` desarma sem criar item.
- Criar o primeiro hexágono; editar título e pressionar Escape: valor persistido, drawer fechado e undo restaurando o valor anterior.
- Criar campo de seleção por Enter; excluir campo com um valor preenchido; toast informa impacto e undo restaura ambos.
- Ajustar largura de anotação, overlay de imagem e curvatura de relação por teclado; outputs acompanham valores, o foco permanece no slider e undo restaura os valores iniciais.
- Tentar Novo projeto com workspace modificado: modal não abre, conteúdo conectado permanece e orientação pede exportação.

## Evidência

- `previews/browser-report.json`
- `previews/audit/desktop-project-creation.png`
- `previews/audit/desktop-editing-integrity.png`

## Validação

`npm run validate` e `npm run smoke` passaram sobre a candidata final; a execução integrada anterior com `HEXMAP_RUN_BROWSER=1 npm run validate` também passou de ponta a ponta:

- 30/30 testes JavaScript;
- 21/21 testes Python;
- schema e auditorias estruturais;
- instalação limpa e `doctor` do pacote;
- certificação CLI/MCP e harnesses;
- build inline autocontido;
- browser smoke completo e evidência visual;
- gates de features e fixtures local-first;
- primeira ativação 3D: `95.3 ms`;
- p95 de render 3D: `16.2 ms`;
- fixture de 192 hexágonos: `526.1 ms` em 2D e `158.3 ms` para ativar 3D;
- console e erros de página: nenhum.

## Limite honesto

A rodada prova os fluxos no Chromium desktop automatizado e por inspeção visual das capturas. Ela não substitui leitor de tela real, teste manual prolongado nem validação em outros motores de navegador.
