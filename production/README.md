# HexMap 3D — arquivo do discovery

Status atual: material histórico preservado. A direção e o signature prototype
foram incorporados ao produto; a implementação vigente está em `../ui-v2/` e
`../renderers/`. Este diretório não é um candidato paralelo nem a fonte do
runtime atual. `qa-report.md` conserva o veredito da rodada original.

Este diretório transforma a exploração 3D em um contrato de produto. A regra
central é simples: o renderer 3D projeta o mesmo mapa `schemaVersion: 1.0.0`;
ele não cria um segundo modelo de dados nem substitui a experiência acessível.

## Ordem de leitura

1. [`experience-brief.md`](experience-brief.md) — perguntas de produto e
   respostas recomendadas.
2. [`reference-deconstruction.md`](reference-deconstruction.md) — pesquisa,
   evidência e limites de originalidade.
3. [`creative-direction.md`](creative-direction.md) — direção escolhida,
   keyframes e tokens.
4. [`architecture.md`](architecture.md) — integração, componentes e contratos.
5. [`world-ledger.md`](world-ledger.md) — cena, câmera, grupos e lifecycle.
6. [`asset-ledger.md`](asset-ledger.md) — materiais, licenças e budgets.
7. [`performance-budget.md`](performance-budget.md) — gates mensuráveis.
8. [`signature-prototype.md`](signature-prototype.md) — risco isolado que deve
   ser provado antes da implementação completa.

## Evidência visual

- baseline atual: [`evidence/references/hexmap-current-desktop.png`](evidence/references/hexmap-current-desktop.png)
- direção desktop aprovada pelo usuário: [`evidence/mockups/route-c-user-approved-desktop.png`](evidence/mockups/route-c-user-approved-desktop.png)
- keyframe mobile: [`evidence/mockups/route-c-relational-fabric-mobile.png`](evidence/mockups/route-c-relational-fabric-mobile.png)

Os mockups são referências de composição, comportamento e materialidade. Não
são prova de runtime, responsividade ou performance.
