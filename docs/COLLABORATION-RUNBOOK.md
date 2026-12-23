# Runbook do serviço colaborativo

## Diagnóstico

```sh
curl -fsS http://127.0.0.1:3100/health/live
curl -fsS http://127.0.0.1:3100/health/ready
HEXMAP_DATABASE=/var/lib/hexmap/hexmap.sqlite npm run server:doctor
```

`ready` só responde 200 quando schema, checksum, `user_version` e integridade SQLite são válidos.

## Criação pública e modo privado

Produção usa `HEXMAP_PUBLIC_ROOM_CREATION=1`: qualquer pessoa cria uma
identidade vinculada ao navegador informando seu nome, sem código. A criação de
sala continua limitada por identidade e por fingerprint anonimizada de conexão.

Para uma instalação privada, defina `HEXMAP_PUBLIC_ROOM_CREATION=0`. Nesse modo,
a emissão de criadores fica restrita ao operador, mas a pessoa autorizada
conclui a ativação na própria interface. Gere um código de uso único no servidor:

```sh
HEXMAP_DATABASE=/var/lib/hexmap/production/hexmap.sqlite npm run server:grant
```

Entregue o código por um canal privado. Ao clicar em **Criar uma sala compartilhada**, a pessoa informa o código e seu nome no diálogo **Ativar criação de salas**. A interface troca o código por uma sessão e retorna diretamente à revisão da sala, sem recarregar ou enviar o mapa antes da confirmação. O link por `/acesso#grant=...` permanece disponível como alternativa compatível.

## MCP remoto

```sh
curl -i https://hexmap.org-agents.work/mcp
```

O `GET` legado deve responder `405`; clientes MCP negociam por `POST`. Valide
`server_info`, `tools/list`, criação/junção, leitura e uma mutação numa sala de
teste. O endpoint é authless; a autoridade da sala vem da `accessKey` emitida
pelas ferramentas. Nunca copie essa chave para logs de incidente.

O catálogo público atual possui 18 ferramentas. Além de `server_info`, confirme
que `create_canvas`, `open_canvas`, `get_map_guide`, `edit_map`, `move_units`, `organize_territory`,
`connect_items` e `design_map` estão presentes e que as instruções do handshake
explicam `read_room` + `expectedRevision`. Um smoke de release deve criar uma
sala descartável, exercer as cinco camadas e imprimir apenas contagens, revisão
e IDs não secretos.

## Backup e restauração

Faça backup pela API SQLite, nunca copiando apenas o arquivo aberto:

```sh
HEXMAP_DATABASE=/var/lib/hexmap/hexmap.sqlite npm run server:backup -- /var/lib/hexmap/backups/hexmap-AAAA-MM-DD-HH.sqlite
```

O comando cria banco consistente, roda `integrity_check`, aplica modo `0600` e grava manifesto. A etapa operacional seguinte deve criptografar e transferir a cópia para outro host, verificando checksum no destino.

Na implantação atual, `hexmap-backup.timer` realiza essa etapa com rclone `crypt` sobre Cloudflare R2. Verifique com:

```sh
systemctl status hexmap-backup.timer
journalctl -u hexmap-backup.service -n 100 --no-pager
```

Ensaio de restauração, sempre para um caminho novo:

```sh
HEXMAP_DATABASE=/var/lib/hexmap/hexmap.sqlite npm run server:restore -- backup.sqlite /tmp/hexmap-restore-test.sqlite
HEXMAP_DATABASE=/tmp/hexmap-restore-test.sqlite npm run server:doctor
```

A restauração muda `roomEpoch`; clientes antigos precisam sincronizar novamente e operações da história anterior são recusadas.

## Atualização

1. Rodar suíte completa e criar backup consistente.
2. Instalar um release imutável em `/opt/hexmap/releases/<build-id>`.
3. Instalar dependências com lockfile e executar `build:inline` e `server:doctor` com banco de homologação.
4. Parar o serviço, trocar `/opt/hexmap/current` e iniciar a unidade.
5. Conferir health, HTTPS, criação pública sem código, WebSocket, entrada por convite, edição humana, catálogo e instruções MCP, fluxo semântico completo, broadcast agente→navegador, exportação e reinício.
6. Só remover releases anteriores depois da janela de observação.

Rollback de código requer schema compatível. Restaurar banco é recuperação de dados: muda épocas e pode perder revisões posteriores ao backup.

## Incidentes

- `STORAGE_UNAVAILABLE`/ready 503: manter proxy no ar, bloquear escrita e verificar disco, permissões e integridade antes de reiniciar.
- disco abaixo de 20%: pausar criação de salas, preservar exportação e liberar espaço fora do banco; não apagar log/recibos silenciosamente.
- corrupção: isolar o arquivo, restaurar em caminho novo, verificar integridade e somente então promover.
- certificado ou WebSocket: conferir DNS, proxy existente e upgrade; não expor a porta 3100 publicamente.

### Cota de criação no Coolify

A imagem resolve `HEXMAP_CREATION_PROXY=coolify-proxy` ao iniciar. Só os endereços privados resolvidos podem encaminhar o IP para a cota de criação. O último salto em X-Forwarded-For deve vir da rede da Cloudflare para que CF-Connecting-IP seja considerado. Revise as faixas de [IPv4](https://www.cloudflare.com/ips-v4) e [IPv6](https://www.cloudflare.com/ips-v6) em `collaboration/creation-address.js` quando o provedor atualizar a lista. Sem proxy conhecido, vale o endereço da conexão. O limite continua sendo cinco criações por hora por endereço, inclusive para agentes que compartilham a mesma saída de rede.
