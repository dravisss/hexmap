# Interface atual

Este diretório é a fonte da experiência visual servida pelo HexMap Studio. O
arquivo `index.html` na raiz é um artefato autocontido gerado daqui; não é o
lugar para editar a interface.

## Mapa

- `src/app.js`: aplicação, estado e interações;
- `src/core.js`: modelo de domínio e validação;
- `src/commands.js`: comandos semânticos e efeitos;
- `src/compat.js`: contrato canônico ↔ estado da interface;
- `src/files.js`: pasta, bundle e serialização;
- `src/svg.js`: projeção 2D;
- `src/webgl.js` e `src/projection3d.js`: projeção 3D;
- `src/collab/`: drafts e adaptação para salas;
- `scripts/build.mjs`: build autocontido para a raiz;
- `tests/`: testes específicos desta implementação;
- `vendor/`: dependências incorporadas e sem rede em runtime.

## Fluxo de mudança

1. Edite `src/`.
2. Rode os testes relevantes em `ui-v2/tests/` e na suíte raiz.
3. Gere os artefatos com `npm run build:inline` na raiz.
4. Confirme que `index.html` e `preview-inline.html` representam o mesmo build.
5. Para mudanças visuais, atualize a evidência proporcional em `previews/` ou
   `qa/`.

O servidor colaborativo importa `core.js` e `commands.js` diretamente. Mudanças
nesses módulos exigem também `npm run test:server`.

Veja [`../ARCHITECTURE.md`](../ARCHITECTURE.md) para o sistema completo.
