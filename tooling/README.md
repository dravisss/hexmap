# Scripts do repositório

- `build_release.py`: constrói wheel, sdist e ZIP standalone determinísticos;
- `check_release.py`: verifica conteúdo, checksums e segurança do release;
- `v2_browser_smoke.py`: exerce a interface atual sem persistir evidências;
- `check_docs.py`: valida navegação e links relativos da documentação.

Scripts de runtime pertencem à superfície que operam (`collaboration/`,
`apps/studio/` ou `agents/skills/`). Este diretório guarda automações transversais.

Processo completo: [`../docs/RELEASE.md`](../docs/RELEASE.md) e
[`../docs/development/VALIDATION.md`](../docs/development/VALIDATION.md).
