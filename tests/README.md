# Testes

As suítes são organizadas pela superfície que provam.

| Local | Cobertura | Comando principal |
|---|---|---|
| `tests/*.test.mjs` | compatibilidade canônica e comandos colaborativos | `npm test` |
| `tests/test_*.py` | plataforma Python e segurança de release | `python3 -m unittest ...` |
| `tests/server/` | salas, persistência, segurança, MCP e browser | `npm run test:server` |
| `tests/load/` | capacidade e concorrência | `npm run test:load-collaboration` |
| `tests/benchmarks/` | medições locais, sem gate funcional | execução explícita |
| `ui-v2/tests/` | comportamento específico da interface atual | comandos documentados em `ui-v2/` |

`python3 validate_package.py` é o gate agregado: ele combina testes, schemas,
skills, instalação limpa e build inline.

Um teste de unidade não prova acessibilidade física, persistência em produção
ou colaboração real por si só. Execute o smoke de navegador quando a mudança
alterar a interface.
