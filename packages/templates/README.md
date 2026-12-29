# @ebilladdress/templates

eBill's template format, as eBill runs it: the template JSON's schema and static checks, the fact catalogue, the sample
and stress documents for every kind, the engine that compiles a template and a document into a BoundView, and the font
tool that turns a font into the glyph data a template carries. The `ebill` CLI checks, compiles and draws templates with
it, so that what passes on a developer's machine passes when the template is pushed.

`src/` is eBill's own code (ebill-sass `packages/domain/templates`), copied unchanged by `scripts/sync.sh` at the commit
`UPSTREAM.json` names; a test holds it to that copy. Never edit it here: change it in eBill, then sync. It is pure
TypeScript with no I/O, no network and nothing private: it runs in the browser and in Node alike.

| Entry                                    | What                                                                      |
| ---------------------------------------- | ------------------------------------------------------------------------- |
| `@ebilladdress/templates`                | `templateSchema`, `checkTemplate`, `FACTS`, `LISTS`, `compileTemplate`…   |
| `@ebilladdress/templates/samples`        | `SAMPLES`: every kind's sample, "missing optional" and stress documents   |
| `@ebilladdress/templates/values`         | how eBill writes each fact's value (`factText`, `boundText`)              |
| `@ebilladdress/templates/fonts`          | the font tool (`buildFace`, `templateFont`) and the font catalogue        |
| `@ebilladdress/templates/font-pins.json` | the SHA-256 of each catalogue font file at the pinned google/fonts commit |

To take a newer eBill: `packages/templates/scripts/sync.sh <ebill-sass checkout> [ref]`, then review the diff as eBill's code.
