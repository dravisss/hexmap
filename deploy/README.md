# Deploy e operação

Arquivos de referência para executar o serviço colaborativo em uma VPS.

- `hexmap.service`: processo principal;
- `hexmap-staging.service`: unidade de staging;
- `hexmap.env.example`: variáveis suportadas, sem segredos;
- `Caddyfile.example` e `nginx-hexmap.conf`: alternativas de proxy TLS;
- `backup.sh`, `hexmap-backup.service` e `hexmap-backup.timer`: backup agendado.

Esses arquivos não substituem o runbook. Antes de atualizar ou restaurar, leia
[`../docs/COLLABORATION-RUNBOOK.md`](../docs/COLLABORATION-RUNBOOK.md) e
[`../docs/COLLABORATION-DEPLOYMENT.md`](../docs/COLLABORATION-DEPLOYMENT.md).

Nunca grave credenciais ou o banco de produção neste diretório.
