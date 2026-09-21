# Agent Skills

Cinco skills portáteis cobrem o HexMap:

| Skill | Responsabilidade |
|---|---|
| `build-hexmap` | transformar material em unidades, territórios e relações |
| `compose-hexmap` | organizar leituras, posições, routing e aparência |
| `audit-hexmap` | validar, renderizar e criticar o resultado |
| `orchestrate-hexmap` | escolher e coordenar modo local, hospedado ou híbrido |
| `collaborate-hexmap` | operar salas públicas pelo MCP remoto |

Cada pasta mantém instruções concisas em `SKILL.md` e carrega referências ou
scripts apenas quando necessário. O instalador copia todas com:

```bash
hexmap skills install --target DIRETORIO
```

O MCP remoto também fornece instruções operacionais no handshake; instalar a
skill colaborativa não é requisito para um cliente conectado ao endpoint
público.

Visão completa: [`../../docs/agents/LLM_INTEGRATION.md`](../../docs/agents/LLM_INTEGRATION.md).
