# Asset ledger — HexMap 3D

Status em 2026-08-31: família representativa integrada. O normal map CC0 está
local, versionado e acompanhado de provenance/checksum; albedo e roughness do
renderer final são procedurais. O ARM permanece preservado, mas não é carregado.

## Assets de runtime

| ID | Trabalho narrativo | Fonte/processo | Licença | Master pretendido | Derivado shipped | Budget shipped / GPU | Color space | Fallback | Estado |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `cell-geometry-v1` | corpo reconhecível da unidade de conhecimento | modelagem procedural própria `RoundedHexPrismGeometry` | HexMap/MIT | fonte JS + fixture | buffers no bundle | `<40 KiB / <0.5 MiB` compartilhado | n/a | hex prism simples | especificado |
| `cell-fiber-book` | fibra editorial mate na célula | [Poly Haven Book Pattern](https://polyhaven.com/a/book_pattern), Rob Tuytel | CC0; evidência em `assets/materials/book-pattern/PROVENANCE.md` | normal GL + ARM 1K locais | normal GL 1K, 176 KiB; ARM não carregado | `176 KiB shipped / ~1.3 MiB decoded` | normal linear | normal procedural neutra + albedo/roughness procedural | integrado |
| `studio-room-env` | luz difusa sem look cinematográfico | `RoomEnvironment` do Three.js + rig product-owned | MIT/HexMap | código/bundle local | sem HDR externo | `0 bytes externos` | linear | hemisphere + directional | integrado |
| `cluster-membrane` | tornar adjacency/tensão legível | geometria e shader product-owned derivados do hull | HexMap/MIT | fonte + golden fixtures | sem asset externo; reusa microfibra ou máscara procedural | `<60 KiB / <4 MiB` | mask linear | fill + outlines CSS-color | especificado |
| `relation-thread` | direção e ligação entre estruturas | curvas do router + line material + arrowhead procedural | HexMap/MIT | fonte + routing fixtures | buffers gerados em runtime | `<30 KiB / <2 MiB` | cores lineares internamente | SVG atual | especificado |
| `poster-2d` | fallback sem WebGL e first paint | publicação do renderer atual | HexMap/MIT | SVG/HTML atual | SVG otimizado/local | `≤250 KiB / n/a` | sRGB | conteúdo DOM completo | existente |

Poly Haven declara seus assets como CC0 em sua [página de licença](https://polyhaven.com/license).
Mesmo sem atribuição obrigatória, autor, URL, data e transformação serão
preservados por auditabilidade.

## Regras de derivação

1. O master nunca é servido diretamente.
2. Dimensionar pela cobertura projetada; não usar 4K por default.
3. Verificar base color/emissive em sRGB e mapas de dados sem color space.
4. Comparar PNG/JPEG versus KTX2 visualmente e medir decode/latência antes de
   escolher compressão.
5. Não usar displacement real para a fibra; normal/roughness devem permanecer
   sutis e não deformar a silhueta.
6. Recolorir via `instanceColor`, preservando luminância e contraste.
7. Armazenar licença e checksum ao lado do master.
8. Runtime publicado não busca nenhum desses URLs.

## Assets de direção, não shipped

| ID | Caminho | Processo | Uso | Estado |
| --- | --- | --- | --- | --- |
| `mockup-route-a` | `evidence/mockups/route-a-stratigraphic-atlas-desktop.png` | OpenAI built-in image generation, 2026-08-29 | comparação rejeitada | arquivo local |
| `mockup-route-b` | `evidence/mockups/route-b-knowledge-observatory-desktop.png` | OpenAI built-in image generation, 2026-08-29 | comparação rejeitada | arquivo local |
| `mockup-route-c-desktop` | `evidence/mockups/route-c-user-approved-desktop.png` | OpenAI built-in image generation, 2026-08-29; aprovado pelo usuário | keyframe desktop | direção aprovada |
| `mockup-route-c-mobile` | `evidence/mockups/route-c-relational-fabric-mobile.png` | OpenAI built-in image generation, 2026-08-29 | keyframe mobile | direção aprovada |

Prompts e limitações estão em [`mockup-provenance.md`](mockup-provenance.md).

## Prefetch e falha

| Asset | Prefetch | Required? | Missing behavior |
| --- | --- | --- | --- |
| bundle Three.js | ao ativar 3D ou em idle após first paint | sim para 3D | manter 2D e informar |
| cell fiber | com o bundle | não | material procedural |
| HDRI | depois da fibra, antes da primeira troca visível | não | rig de luz procedural |
| poster 2D | first paint | sim | HTML/DOM básico ainda utilizável |

## Gate

**Asset readiness da família integrada: PASS.** O asset externo efetivamente
usado tem fonte, autor, licença, checksum, fallback e comparação no runtime
desktop/mobile. KTX2 e HDR externo foram deliberadamente rejeitados para esta
release: não são necessários para a direção e aumentariam decode/memória.
