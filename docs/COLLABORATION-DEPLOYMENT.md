# Implantação do piloto — 20 de setembro de 2026

## Topologia verificada

- fonte de release na VPS: `/root/projects/hexmapserver`;
- runtime fixado: Node.js `v24.21.0` ARM64 em `/opt/node-v24.21.0`;
- releases imutáveis: `/opt/hexmap/releases/<commit>`;
- produção: `/opt/hexmap/current`, `127.0.0.1:3100`, `/var/lib/hexmap/production/hexmap.sqlite`;
- homologação: `/opt/hexmap/staging-current`, `127.0.0.1:3101`, `/var/lib/hexmap/staging/hexmap.sqlite`;
- proxy público: instância Nginx do DeerFlow iniciada com `/tmp/nginx.prod.conf`, não o `nginx.service`;
- fonte persistente dos hosts: `/root/projects/deer-flow/docker/nginx/subdomains/hexmap.conf`;
- produção: `https://hexmap.org-agents.work`;
- homologação: `https://hexmap-staging.org-agents.work`.

Produção e homologação devem definir `HEXMAP_PUBLIC_ROOM_CREATION=1` e uma
`HEXMAP_RATE_LIMIT_SECRET` aleatória e estável. O proxy precisa encaminhar o IP
real; o processo Node confia no proxy configurado e persiste apenas uma
fingerprint com hash para limitar criações públicas.

O MCP remoto é servido no mesmo processo e domínio em `/mcp`. Não requer uma
porta, proxy ou banco separados.

## Release pública verificada

A release `15dbb56f33c48cc5a49870347aad5973fa96ab98` foi promovida pelos mesmos
artefatos imutáveis para staging e produção. Ela inclui criação pública,
publicação de projetos locais, bloqueio e prévia remota de arraste, MCP
semântico e instruções entregues durante o handshake.

Antes da promoção foram criados backups SQLite consistentes dos dois ambientes.
Depois da promoção, ambos os serviços ficaram ativos, `server:doctor` confirmou
SQLite `3.53.4` e schema `3`, o fluxo de dois navegadores convergiu na revisão 4
e o smoke MCP criou e refinou um mapa até a revisão 9. O handshake externo
confirmou 16 ferramentas e as instruções do servidor tanto em staging quanto em
produção.

O DNS wildcard e o certificado Cloudflare existentes cobrem ambos os hosts. O Node escuta somente em loopback. O bloco exato do HexMap precede o regex genérico de staging e não adiciona CORS.

## Evidência E6

Em homologação e produção, o teste externo abriu duas sessões isoladas, criou a
identidade pública do responsável, criou sala, resgatou convite, confirmou
movimento e edição em ambos os navegadores, executou undo e redo e baixou uma
exportação da revisão 4. O rascunho local permaneceu isolado.

Na homologação, um reinício do serviço preservou uma sala na revisão 4. A API de backup SQLite gerou cópia consistente; a restauração em banco separado passou no diagnóstico e mudou as épocas das salas.

## Backup fora do host

`hexmap-backup.timer` executa a cada hora com atraso aleatório. A unidade:

1. cria backup SQLite consistente e manifesto;
2. calcula SHA-256;
3. cifra nomes e conteúdo com o backend `crypt` do rclone;
4. envia ao Cloudflare R2 em prefixo exclusivo;
5. mantém 24 horários, 7 diários e 4 semanais aproximadamente;
6. preserva somente dois dias de cópias locais.

Uma cópia enviada foi baixada do R2, teve SHA-256 conferido, foi restaurada em caminho novo e passou em `server:doctor`. A configuração de recuperação do rclone também foi copiada para fora da VPS, em `/Users/Ravi/.config/hexmap/backup-rclone.conf`, com modo `0600`. Esse arquivo é segredo operacional e não pertence ao Git.

## Particularidades do host

O `nginx.service` aparece falho porque as portas 80/443 pertencem à instância manual do DeerFlow. Para testar/recarregar o proxy correto:

```sh
nginx -t -c /tmp/nginx.prod.conf -p /root/projects/deer-flow
nginx -s reload -c /tmp/nginx.prod.conf -p /root/projects/deer-flow
```

Não iniciar o serviço Nginx do sistema sem antes reconciliar essa topologia. O disco estava em 75% no inventário; releases, bancos e retenção devem continuar monitorados.
