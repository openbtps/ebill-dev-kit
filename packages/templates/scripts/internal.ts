// What counts as a reference to eBill's internals in the copy of its code: its design pages, its tickets, who decided
// what, and its own repository's paths outside this package. scripts/clean.ts takes them out of the comments, and
// test/clean.test.ts holds the whole copy to having none. One list, used by both.
export const INTERNAL: readonly RegExp[] = [
  /confluence|atlassian/i,
  /\bEBA-\d+/,
  /ebill-sass/i,
  /\bfounder\b/i,
  /\bslice \d/i,
  /\b(api|web|worker)\/src\b/,
  /\bpackages\/(db|domain|design-tokens)\b/,
  /\bmigrations\//,
  /\bdevices C\d/,
  /\bscripts\/(build-fonts|digit-shapes|font-pins)\b/,
  /\b(Bhupendra|Mahendra)\b/,
];
