# Contribuindo

Obrigado por contribuir com o HexMap Studio. O projeto mantém uma superfície
local-first simples: Markdown e YAML são conteúdo canônico, `.hexmap/map.json`
guarda layout e relações, e nenhum banco ou backend remoto é requisito.

## Fluxo

1. Abra uma issue para uma mudança maior e descreva a motivação, o escopo e o
   comportamento de fallback.
2. Crie uma branch curta a partir de `main` e faça commits pequenos e
   explicativos. Não inclua segredos, mapas pessoais, artefatos de `dist/` ou
   `__pycache__`.
3. Atualize testes e documentação na mesma mudança. O editor editável vive em
   `apps/studio/src/`; gere os HTMLs distribuíveis com `npm run build:web`.
4. Rode `PYTHONPATH=local python3 tooling/validate_package.py`, `npm test`,
   `npm run test:docs` e os checks focados. Para mudanças de distribuição,
   rode `python3 tooling/build_release.py` e `python3 tooling/check_release.py`
   em um diretório temporário.

## Write-set e revisão

Não misture alterações visuais com hardening de release. Mudanças em
`apps/studio/src/` e no HTML distribuível exigem os testes V2 e, quando aplicável, o
smoke de navegador. Toda entrada externa deve falhar fechada e toda operação de
escrita deve ser delimitada por uma raiz explícita.

Pull requests devem explicar: arquivos alterados, testes executados, limites
novos, compatibilidade de browser e qualquer gate que não pôde ser executado.
