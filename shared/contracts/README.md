# Contratos públicos

Este diretório define superfícies que consumidores externos podem tratar como
estáveis.

- `CONTRACT.md`: contrato portátil do projeto;
- `COMPATIBILITY.md`: versões e comportamento fail-closed;
- `ERRORS.md`: códigos de erro estáveis;
- `LIMITS.md`: limites suportados;
- `PUBLICATION.md`: publicação standalone;
- `protocol/`: schemas das mensagens colaborativas V1.

Mudanças incompatíveis exigem migração, testes de round-trip e registro no
[`../../CHANGELOG.md`](../../CHANGELOG.md). A implementação deve adaptar-se ao
contrato; não altere schemas apenas para acompanhar uma conveniência interna da
interface.

Veja também [`../schemas/`](../schemas/) e
[`../../ARCHITECTURE.md`](../../ARCHITECTURE.md).
