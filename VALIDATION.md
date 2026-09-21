# Validação

O repositório valida o editor V2, o contrato canônico, a automação local e o
serviço colaborativo. Testes não gravam screenshots nem relatórios de evidência
no checkout.

## Rotina principal

```bash
npm test
npm run test:server
python3 -m unittest tests/test_platform.py tests/test_release_security.py -v
python3 validate_package.py
```

`npm test` cobre o adaptador entre o formato público e a V2, comandos
colaborativos e os testes de domínio da interface. `npm run test:server` cobre
salas, MCP, segurança e backup.

## Browser smoke opcional

Com Playwright e um navegador compatível instalados:

```bash
npm run smoke
```

O smoke verifica 2D, 3D, fallback de WebGL, leitura, exportação canônica e
layout mobile. Ele retorna o resultado no terminal e não persiste capturas.

## Distribuição

```bash
python3 scripts/build_release.py --output-dir /tmp/hexmap-release --clean
python3 scripts/check_release.py --dist /tmp/hexmap-release
```

O pacote standalone contém os HTMLs V2 autocontidos; wheel e sdist preservam a
CLI, MCP local, contratos, exemplos e documentação de uso.
