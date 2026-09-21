# QA e contraprovas

Este diretório é um arquivo de evidências de aceite, não uma segunda fonte de
arquitetura nem uma lista automática de trabalho atual.

## Organização

- relatórios `HEXMAP-*`: rodadas funcionais e visuais datadas;
- `public-release-d-f/`: aceite e capturas do release público;
- `universal-mapping-10.2/`: evidência da gramática universal;
- `universal-platform/`: relatórios e artefatos da plataforma de agentes;
- `round-2-before/` e `round-2-after/`: comparação visual preservada.

Leia primeiro o relatório Markdown da rodada e só depois as imagens associadas.
Uma captura comprova apenas o estado observado naquele cenário. O estado atual
do produto está em [`../ARCHITECTURE.md`](../ARCHITECTURE.md), nos testes e no
runtime correspondente.

Novas evidências devem registrar commit, ambiente, comando, viewport e limites
não exercitados. Evite despejar screenshots sem relatório de interpretação.
