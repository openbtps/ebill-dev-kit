# The starter's fonts

`ebill app init --template` copies this folder into a template's `design/fonts/`. It holds two faces of eBill's font
catalogue, so a new template compiles with no network:

| Family     | File                             | Licence                           |
| ---------- | -------------------------------- | --------------------------------- |
| Geist      | `geist/Geist[wght].ttf`          | SIL OFL 1.1, `geist/OFL.txt`      |
| Geist Mono | `geist-mono/GeistMono[wght].ttf` | SIL OFL 1.1, `geist-mono/OFL.txt` |

Both are the files of google/fonts at the commit eBill's catalogue pins (`FONT_SOURCE_COMMIT`), unchanged; their SHA-256
are the ones eBill records (`@ebilladdress/templates/font-pins.json`), and a test holds them to it. `ebill app fonts`
lists the rest of the catalogue and adds any face to a design the same way.
