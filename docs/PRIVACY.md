# Privacidade e fronteiras de dados

HexMap funciona em dois modos distintos. O modo local não exige nem contata o
serviço colaborativo. Uma sala hospedada existe somente depois de uma publicação
explícita e guarda uma cópia independente do projeto.

## Modo local

O conteúdo canônico permanece em arquivos Markdown com frontmatter YAML; layout,
relações e leituras ficam em `.hexmap/`. Bundles e JSON são cópias portáteis. O
preview pode guardar estado de interface no `localStorage` do navegador.

Abrir uma pasta, editar, salvar, importar, exportar, renderizar ou usar o MCP
stdio local não envia o mapa à instância pública. O servidor local embutido é um
servidor loopback de arquivos e não possui login, banco, sincronização,
telemetria ou endpoint de upload colaborativo.

## Sala hospedada

Ao confirmar **Criar sala**, o navegador serializa e envia o projeto mostrado no
resumo de escopo. Isso pode incluir notas, frontmatter, territórios, relações,
leituras, anotações e assets incorporados. `.git`, backups, segredos e arquivos
fora do projeto serializado não são incluídos.

A sala usa banco SQLite e backups operacionais. Não há criptografia ponta a
ponta: o operador da instância, processos com acesso à VPS e quem controla os
backups podem ler o conteúdo. Use a hospedagem pública somente para material
compatível com essa fronteira.

A instância oficial não carrega analytics, anúncios ou recursos de terceiros.
Referências HTTP a imagens são preservadas como texto e não são buscadas pelo
servidor. Logs operacionais podem registrar horários, rotas, status e
fingerprints irreversíveis usadas para limite de criação; segredos de sala não
devem ser registrados.

## Identidade e segredos

Não existe cadastro público obrigatório. O nome informado identifica a pessoa ou
agente dentro das salas. Cookies de sessão, `accessKey`, convites, códigos de
ativação privada e chaves de recuperação concedem autoridade e devem ser
protegidos como senhas.

O banco guarda hashes dos segredos, não os valores recuperáveis. Isso não torna
o conteúdo da sala secreto para o operador. Convites podem ser revogados;
revogação impede novos acessos, mas não apaga cópias que alguém já exportou.

## Exclusão, exportação e backups

O responsável pode exportar uma revisão, arquivar ou excluir a sala pela
interface. Uma exportação passa a ser uma cópia local independente. Excluir a
sala remove o acesso ativo conforme o contrato do serviço, mas dados podem
permanecer em backups até a rotação operacional terminar.

Na instalação oficial, backups cifrados fora do host mantêm aproximadamente 24
cópias horárias, 7 diárias e 4 semanais. Essa janela é uma política operacional
da instância, não uma característica obrigatória do software auto-hospedado.

## Limites da promessa

- extensões de navegador, plugins, clientes MCP e ferramentas externas podem
  observar ou sincronizar dados fora do controle do projeto;
- um processo com acesso à conta local pode ler os arquivos como qualquer outro
  programa;
- `--allow-network` expõe o diretório servido e não adiciona autenticação;
- uma instalação auto-hospedada define seus próprios logs, retenção, backups e
  controles de acesso;
- a instância pública é de melhor esforço, não um cofre de dados sensíveis nem
  um serviço com SLA.

Para dados sensíveis, prefira o modo local, use permissões mínimas, mantenha o
servidor em loopback e proteja backups/versionamento. Para uma sala, leia também
[`HOSTED-SERVICE.md`](HOSTED-SERVICE.md) e
[`COLLABORATION-SECURITY.md`](COLLABORATION-SECURITY.md).
