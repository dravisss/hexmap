# Contraprova visual — HexMap 3D

Data: 2026-08-29  
Escopo: somente evidência visual; nenhum código de produto alterado.

As imagens usam como referências primárias `../mockups/route-c-user-approved-desktop.png` e `../mockups/route-c-relational-fabric-mobile.png`. São mockups raster (não prova de runtime, responsividade, contraste medido ou performance). O gerador entregou desktop em 1586×992 e mobile em 853×1844, mantendo aproximadamente as proporções-alvo 1440×900 e 390×844.

## 01 — desktop rest / altura neutra / uma legenda

- **Arquivo:** `01-desktop-rest-neutral-completude.png`
- **Estado:** rest state, nenhuma célula elevada; legenda única `Completude` com escala `Baixa`–`Alta`.
- **Risco testado:** altura sem campo selecionado virar decoração/confusão; excesso de legendas.
- **Prompt:** “Desktop 16:10 HexMap em vista ortográfica oblíqua, todas as células na mesma altura neutra; uma única legenda DOM ‘Completude’ com ‘Baixa’ e ‘Alta’; controles, labels e inspector como HTML; fibras mate, membranas e relações opacas; sem movimento, terreno, água, neon, partículas, bloom ou texto de canvas.”
- **Crítica:** **keep.** A neutralidade de altura é visualmente clara e só há uma legenda. A escala aparece também como subtítulo em caixa alta dentro do inspector, uma duplicação pequena que deve ser removida no runtime para cumprir literalmente “um único campo/legenda”.

## 02 — midpoint de drag / origem / destino válido

- **Arquivo:** `02-desktop-midpoint-drag.png`
- **Estado:** `lifting → dragging(valid)`; `Autoridade` elevada, origem em ghost tracejado, um único destino válido `Capacidade`, relação transitória com seta.
- **Risco testado:** usuário não distinguir origem, destino e relação temporária; topologia parecer mutada antes do commit.
- **Prompt:** “Midpoint de mover em desktop: uma célula selecionada elevada, ghost tracejado na origem, uma única inserção válida contornada, uma relação transitória opaca com arrowhead; mapa e labels estáveis; labels DOM ‘Origem’, ‘Destino válido’, ‘Arraste para mover’; sem confirmação/commit nem candidatos adicionais.”
- **Crítica:** **keep.** Os três papéis são distinguíveis sem depender só de cor, e o inspector explicita que ainda está movendo. A relação azul é forte; no runtime deve permanecer claramente transitória e não se misturar às relações canônicas.

## 03 — destino inválido / cancel

- **Arquivo:** `03-desktop-invalid-cancel.png`
- **Estado:** drag cancelável sobre slot inválido; origem preservada, candidato com hachura neutra, aviso e botão `Cancelar`.
- **Risco testado:** destino inválido/cancel legíveis para quem não distingue vermelho; evitar aparência de commit.
- **Prompt:** “Desktop com origem ghost, candidato inválido usando contorno grafite e hachura diagonal (sem vermelho), notice DOM ‘Destino indisponível’, ‘Nenhuma alteração foi aplicada’ e ação ‘Cancelar’; sem confirmação de commit.”
- **Crítica:** **revise.** A hachura, o ícone de proibido e a mensagem tornam a invalidade legível sem vermelho. Porém, a seta azul tracejada ainda aponta para o slot inválido e pode ser lida como rota permitida; remover essa seta ou trocar por um conector explicitamente bloqueado antes de aceitar o estado.

## 04 — mobile rest

- **Arquivo:** `04-mobile-rest.png`
- **Estado:** rest state em 390×844 proporcional; sem ferramenta Mover ativa, sem sheet, sem célula elevada.
- **Risco testado:** mapa e labels continuarem legíveis sob label budget menor, safe areas e controles touch grandes.
- **Prompt:** “Portrait mobile 390×844, HexMap em rest state ortográfico oblíquo, três clusters com labels prioritários, top bar móvel, hamburger, título ‘Sistema organizacional’, navegação inferior ‘Mapa’, ‘Relações’, ‘Buscar’, ‘Mais’, botão ‘2D’; sem inspector ou transição.”
- **Crítica:** **keep.** A composição reserva safe areas, mantém o mapa reconhecível e os controles parecem DOM. O mockup não prova targets de 44 CSS px nem reflow a 200%; isso continua gate de runtime.

## 05 — mobile move / bottom sheet / confirmação

- **Arquivo:** `05-mobile-move-bottom-sheet.png`
- **Estado:** preview válido pendente de confirmação; origem tracejada, destino único, bottom sheet com `Cancelar` e `Confirmar mover`.
- **Risco testado:** sheet esconder origem/destino ou deixar a confirmação fora do alcance do polegar.
- **Prompt:** “Portrait mobile com uma célula elevada, ghost de origem e um destino válido; bottom sheet DOM dentro da safe area contendo ‘Autoridade’, ‘Informação → Destino’, ‘Cancelar’ e ‘Confirmar mover’; mapa ainda visível; sem commit e sem candidatos inválidos.”
- **Crítica:** **revise.** Origem, destino e ações são visíveis e a hierarquia de confirmação é clara. A sheet ocupa quase toda a metade inferior e elimina a navegação inferior; validar no produto se isso é intencional e se o destino continua visível nos menores 320×720.

## 06 — reduced-motion estático

- **Arquivo:** `06-reduced-motion-static.png`
- **Estado:** frame estático de preview pronto; origem, destino e controles sem spring, damping, blur ou streaks.
- **Risco testado:** remover animação não remover a semântica de origem/destino/foco nem criar “movimento” implícito.
- **Prompt:** “Desktop reduzido de movimento: preview já assentado, origem ghost estática, destino válido estático, painel DOM ‘Movimento pronto’ com ‘Cancelar’ e ‘Confirmar mover’; nenhuma seta de deslocamento, blur, stagger, spring ou damping.”
- **Crítica:** **keep.** O frame comunica o estado sem pistas temporais e mantém foco, origem, destino e ações. Ainda é necessário teste com `prefers-reduced-motion` real para confirmar que RAF transitório e damping são de fato removidos.

## Síntese de riscos residuais

- **Contraste:** os mockups usam cor + contorno + elevação + texto, mas não medem luminância; validar contraste de labels, hachura e cobalt em fundo oat no renderer real.
- **Mobile:** 05 precisa de verificação em 320×720/375×812; a área de confirmação pode comprimir o mapa e a navegação.
- **Semântica inválida:** 03 é o único estado não aprovado para implementação visual sem ajuste, pois a seta azul contradiz a mensagem de bloqueio.
- **Materialidade:** não há terreno, biomas, árvores, água, jogo, neon, partículas, bloom, DOF, logos, watermarks ou nomes de estilo nas imagens.
- **Limite de evidência:** nenhuma imagem prova performance, acessibilidade de teclado/touch, 200% zoom, context loss, asset failure, paridade 2D/3D ou lifecycle.

**Resultado:** 01 keep · 02 keep · 03 revise · 04 keep · 05 revise · 06 keep.
