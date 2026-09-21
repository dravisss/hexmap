# Instalação

## Sem instalação — serviço hospedado

Abra [https://hexmap.org-agents.work](https://hexmap.org-agents.work) para usar
o editor público. A criação de salas é aberta e pede apenas o nome que será
mostrado aos participantes. Não é necessário instalar Python, Node.js ou um
cliente local.

O serviço também aceita projetos locais como cópias explícitas: abra uma pasta
Markdown, bundle ou JSON no navegador hospedado e escolha **Compartilhar**. A
pasta original não é observada nem sincronizada depois da publicação.

Para agentes, configure o endpoint Streamable HTTP
`https://hexmap.org-agents.work/mcp`. Veja [`HOSTED-SERVICE.md`](HOSTED-SERVICE.md)
e [`REMOTE-MCP.md`](REMOTE-MCP.md).

## PyPI (wheel)

Em um ambiente virtual:

```bash
python -m venv .venv
source .venv/bin/activate       # Windows: .venv\Scripts\activate
python -m pip install --upgrade pip
python -m pip install hexmap-studio==0.10.2
hexmap doctor --json
```

O pacote instala `hexmap` e `hexmap-mcp`. A dependência `visual` é opcional:
`python -m pip install 'hexmap-studio[visual]==0.10.2'` instala Playwright para
capturas; o editor e a CLI headless não precisam dela.

## GitHub / fonte

Para testar uma revisão específica sem publicar no PyPI:

```bash
git clone https://github.com/dravisss/hexmap-studio hexmap-studio
cd hexmap-studio
python -m pip install .
```

Em CI, fixe uma tag ou SHA e verifique o `SHA256SUMS.txt` anexado à release.
Não execute `pip install` de um branch móvel em produção.

## Download local

O arquivo `editor.html` pode ser aberto diretamente. Para a distribuição
standalone, extraia `hexmap-studio-0.10.2-standalone.zip` e abra `editor.html`.
O ZIP não executa código de instalação e não requer
Python.

## Servidor local

```bash
PYTHONPATH=local python -m hexmap.static_server
# http://127.0.0.1:8123
```

O servidor só escuta loopback por padrão. Consulte `python -m hexmap.static_server --help`
antes de escolher outro host; expor a porta exige `--allow-network` e uma
camada de autenticação/rede controlada pelo operador.

## Reprodutibilidade

Para construir os três artefatos (wheel, sdist e standalone) e o manifesto:

```bash
python -m pip install build
python tooling/build_release.py --output-dir /tmp/hexmap-dist
python tooling/check_release.py --dist /tmp/hexmap-dist
```

`SHA256SUMS.txt` é ordenado e calculado sobre os bytes finais. A construção
standalone usa entradas ordenadas e timestamp determinístico (`SOURCE_DATE_EPOCH`
ou zero), permitindo comparar dois builds do mesmo checkout.
