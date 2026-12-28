# eBill's font catalogue, bundled with the CLI

The faces a template may draw in, so a design is made with exactly the faces eBill draws and nothing is fetched at any
time. `ebill app init --template` copies them into a template's `design/fonts/`, with `fonts.css`; the compiler and the
preview load them into the browser from here.

| Family                     | File                                                                       | Licence                                           |
| -------------------------- | -------------------------------------------------------------------------- | ------------------------------------------------- |
| Geist                      | `geist/Geist-Variable-latin.woff2`                                         | SIL OFL 1.1, `geist/OFL.txt`                      |
| Geist Mono                 | `geist-mono/GeistMono-Variable-latin.woff2`                                | SIL OFL 1.1, `geist-mono/OFL.txt`                 |
| Source Serif 4             | `source-serif-4/SourceSerif4-Variable-latin.woff2`                         | SIL OFL 1.1, `source-serif-4/OFL.txt`             |
| Atkinson Hyperlegible Next | `atkinson-hyperlegible-next/AtkinsonHyperlegibleNext-Variable-latin.woff2` | SIL OFL 1.1, `atkinson-hyperlegible-next/OFL.txt` |

Copied unchanged from eBillAddress's own bundled fonts (ebill-sass `packages/design-tokens/fonts`), which are the
variable fonts subset to Basic Latin, Latin-1, Latin Extended-A, general punctuation, € and ™, as WOFF2.

INTERIM (EBA-595): eBill's font catalogue pipeline (ebill-sass slice 2) replaces this list and these files when it is
published.
