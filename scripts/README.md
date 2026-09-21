# Scripts do repositório

- `build_release.py`: constrói wheel, sdist e ZIP standalone determinísticos;
- `check_release.py`: verifica conteúdo, checksums e segurança do release;
- `v2_browser_smoke.py`: exerce a interface atual e atualiza a evidência V2;
- `check_docs.py`: valida navegação e links relativos da documentação.

Scripts de runtime pertencem à superfície que operam (`server/`, `ui-v2/` ou
`skills/`). Este diretório guarda apenas automações transversais do repositório.

Processo completo: [`../docs/RELEASE.md`](../docs/RELEASE.md) e
[`../VALIDATION.md`](../VALIDATION.md).
