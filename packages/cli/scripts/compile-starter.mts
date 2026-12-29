// Compiles the starter design (templates/template-format/design) into the template.json `ebill app init --template`
// writes beside it, so a new template passes `ebill app validate` at once. Run after changing the starter design:
//   pnpm --filter @ebilladdress/cli starter
// template.test.ts fails while the two disagree.
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { initApp } from "../src/init.ts";
import { compileProject, formatProblems } from "../src/template-format/project.ts";

const dir = await mkdtemp(join(tmpdir(), "ebill-starter-"));
try {
  const made = await initApp(join(dir, "starter"), { template: true });
  const compiled = await compileProject(made.dir);
  if (compiled.problems.length > 0) throw new Error(`The starter design does not compile:\n${formatProblems(compiled)}`);
  await writeFile(new URL("../templates/template-format/template.json", import.meta.url), `${JSON.stringify(compiled.template, null, 2)}\n`);
  console.log("Wrote templates/template-format/template.json.");
} finally {
  await rm(dir, { recursive: true, force: true });
}
