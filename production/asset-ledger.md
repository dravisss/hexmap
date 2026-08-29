# Asset ledger — HexMap 3D

Status: planejamento de assets; fontes externas ainda não baixadas nem
derivadas. Nenhum item candidato pode entrar no runtime antes de licença,
master e derivado serem guardados juntos.

## Assets de runtime

| ID | Trabalho narrativo | Fonte/processo | Licença | Master pretendido | Derivado shipped | Budget shipped / GPU | Color space | Fallback | Estado |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `cell-geometry-v1` | corpo reconhecível da unidade de conhecimento | modelagem procedural própria `RoundedHexPrismGeometry` | HexMap/MIT | fonte JS + fixture | buffers no bundle | `<40 KiB / <0.5 MiB` compartilhado | n/a | hex prism simples | especificado |
| `cell-fiber-book` | fibra editorial mate na célula | [Poly Haven Book Pattern](https://polyhaven.com/a/book_pattern), Rob Tuytel | CC0 | mapas 4K/8K originais + página/licença | base color 1K + normal/roughness/ORM 1K, KTX2 se o teste passar | `≤700 KiB / ≤12 MiB` | base sRGB; normal/roughness/ORM linear | roughness procedural + noise leve | candidato |
| `studio-soft-08` | luz difusa e contato sem look cinematográfico | [Poly Haven Studio Small 08](https://polyhaven.com/a/studio_small_08), Sergej Majboroda | CC0 | 1K/2K HDR original + página/licença | 1K `.hdr`, PMREM no load | `≤1.4 MiB / ≤12 MiB` | linear HDR | hemisphere + directional | candidato |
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

**Asset readiness aberto.** A família é viável e possui fonte/licença, mas o
master e os derivados ainda não foram produzidos, comprimidos nem comparados no
desktop/mobile real.
