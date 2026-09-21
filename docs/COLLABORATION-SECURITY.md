# Modelo de segurança da colaboração V1

## Fronteiras

O navegador não é autoridade. O serviço revalida sessão e participação em cada frame, deriva recursos do comando no núcleo, verifica reserva e stamps, valida o projeto resultante e confirma somente depois do commit SQLite. Salas, snapshots, replay, recibos e exportações exigem participação vigente.

Segredos de sessão, convite, ativação e recuperação têm 32 bytes aleatórios em base64url. Apenas hashes de segredos de alta entropia ficam no banco. Links usam fragmento e a UI o remove da barra antes do POST. O serviço não carrega analytics ou recursos de terceiros.

O MCP remoto é authless no transporte para permitir instalação direta em
clientes diversos, mas não concede acesso anônimo às salas. `create_room` e
`join_room` emitem uma `accessKey` de alta entropia que reutiliza a mesma
sessão, expiração, participação e revogação do núcleo HTTP. Ela deve ser tratada
como bearer secret e nunca é registrada pelo aplicativo. Ferramentas de sala
revalidam a sessão e a participação a cada chamada.

## Controles de transporte e navegador

- allowlist exata de origem para HTTP mutável e WebSocket;
- CSRF ligado à sessão para mutações autenticadas;
- `Sec-Fetch-Site` rejeitado quando não é `same-origin`/`none`;
- CSP hospedada por hashes, sem `unsafe-inline` ou `unsafe-eval`;
- HSTS em produção, `nosniff`, `DENY`, `no-referrer` e Permissions Policy restritiva;
- WebSocket sem compressão, frame máximo de 16 MiB e schema estrito;
- MCP Streamable HTTP oficial, stateless, com payload de 8 MiB, host permitido e rate limit;
- cookie de produção `__Host-`, sem `Domain`;
- banco e backups fora da raiz pública.

## Conteúdo

O renderer existente escapa HTML não confiável e bloqueia links não HTTP. O servidor não executa conteúdo dos projetos, não busca imagens remotas e não introduz chamadas a IA. Assets incorporados continuam sujeitos aos limites do formato validados por `assertProject`.

## Testes adversariais automatizados

`npm run test:server` cobre origem incorreta/ausente, CSRF, Fetch Metadata, tipo de conteúdo, cookie seguro, CSP, campos extras, frames malformados e oversized, idempotência, isolamento de recibo, undo conflitante, integridade de snapshot e restauração com nova época.

## Limitações declaradas

Não há criptografia ponta a ponta: o operador da VPS pode acessar o banco e
backups. Revogação impede novas leituras, mas não apaga cópias já obtidas. A V1
não combina edição offline nem texto caractere a caractere. Retenção fora do
host é responsabilidade operacional e não é imposta pelo código do aplicativo.

Na instância oficial, backup cifrado fora do host e restauração foram
verificados; a retenção aproximada está documentada em
`COLLABORATION-DEPLOYMENT.md`. Essa é uma garantia operacional daquela
instância, não uma propriedade imposta pelo código a instalações próprias.

A instalação pública não possui cadastro, CAPTCHA ou moderação de conteúdo.
Limites persistentes por fingerprint reduzem abuso, mas não substituem
observabilidade operacional e uma política de retenção.
