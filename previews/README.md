# Previews e evidência visual

Capturas e relatórios produzidos por smoke tests e auditorias visuais.

- `v2-integration/`: evidência mínima usada pelo gate atual da interface;
- `audit/`: estados e viewports de rodadas adversariais;
- arquivos na raiz: comparações e relatórios de ciclos anteriores.

Esses arquivos são artefatos observados, não fonte de código. A fonte da
interface atual está em [`../ui-v2/src/`](../ui-v2/src/) e o gate agregado em
[`../validate_package.py`](../validate_package.py).

Ao atualizar uma captura usada por aceite, atualize também o relatório
estruturado correspondente e registre o cenário que ela demonstra.
