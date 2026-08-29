# Compatibilidade de browsers

O editor usa JavaScript ES modules, SVG, CSS moderno, `localStorage` e APIs de
gesto. A matriz abaixo é o contrato suportado para a série 10.1:

| Navegador | Desktop | Mobile | Observação |
| --- | --- | --- | --- |
| Chromium 120+ | suportado | suportado | smoke automatizado usa Chromium |
| Firefox 121+ | suportado | suportado | validar File System Access antes de depender de pasta |
| Safari 17+ | suportado | suportado | bundle JSON é o fallback para seleção de diretório |

Browsers sem ES modules ou SVG moderno não são suportados. A experiência de
pasta local depende da permissão e disponibilidade de File System Access API;
exportar/importar um `hexmap-workspace` continua sendo o caminho portátil.

A validação funcional cobre 390×844, 1024×768 e 1440×900. Teclado, touch,
zoom do browser a 200%, leitor de tela completo, milhares de células e PDF não
fazem parte da garantia de 10.1.0 e devem ser tratados como gates adicionais.
