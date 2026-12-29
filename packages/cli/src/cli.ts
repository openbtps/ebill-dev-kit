import { readFileSync } from "node:fs";
import { relative, resolve } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { Command, CommanderError, InvalidArgumentError } from "commander";
import { deploy, dev, login, logout, release, status, versions, type Context } from "./commands.ts";
import { isLocalApi } from "./credentials.ts";
import { INIT_FILES, InitConflictError, initApp } from "./init.ts";
import { APP_FILE, LISTING_FILE, SKIPPED_CHECKS, validateApp, type Failure } from "./manifest.ts";
import { KINDS, type Kind } from "@ebilladdress/templates";
import { templateChecks } from "./template-format/app.ts";
import { validateTemplateFormat } from "./template-format/validate.ts";
import { NoBrowserError, openBrowser } from "./template-format/browser.ts";
import { describeSample } from "./template-format/describe.ts";
import { addCatalogueFaces, catalogueIds } from "./template-format/fonts.ts";
import { writePreview } from "./template-format/preview.ts";
import { DESIGN_DIR, DesignError, compileProject, formatProblems, writeTemplate } from "./template-format/project.ts";

export interface Io {
  stdout: (text: string) => void;
  stderr: (text: string) => void;
  cwd: string;
  /** Default: the process's. EBILL_API_URL, EBILL_TOKEN and XDG_CONFIG_HOME are read from it. */
  env?: Record<string, string | undefined>;
  /** Default: the global fetch. */
  fetch?: typeof globalThis.fetch;
  /** Where the sign-in is kept. Default: $XDG_CONFIG_HOME/ebill, or ~/.config/ebill. */
  configDir?: string;
  /** Default: a timer. Tests pass one that does not wait. */
  sleep?: (ms: number) => Promise<void>;
}

/** Exit codes: 0 done, 1 something to fix (or bad usage), 2 needs something eBill does not have yet. */
export const EXIT = { ok: 0, failed: 1, unavailable: 2 } as const;

const VERSION = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

function cliVersion(): string {
  const pkg: unknown = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
  const version = typeof pkg === "object" && pkg !== null && "version" in pkg ? pkg.version : undefined;
  return typeof version === "string" ? version : "0.0.0";
}

function parseVersion(value: string): string {
  if (!VERSION.test(value)) throw new InvalidArgumentError("Use x.y.z with no leading zeros and no pre-release part, for example 1.2.0.");
  return value;
}

function parseFormat(value: string): number {
  if (!/^[0-9]+$/.test(value)) throw new InvalidArgumentError("Use 1 or 2.");
  return Number(value);
}

function parsePort(value: string): number {
  const port = Number(value);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new InvalidArgumentError("Use a port number from 1 to 65535.");
  return port;
}

export function formatFailures(failures: Failure[]): string {
  return failures.map((failure) => `  ${failure.path}  (${failure.check})\n    ${failure.reason}\n`).join("");
}

function skippedNote(): string {
  return `Not checked here, because they need the network (eBill checks them when you deploy): ${SKIPPED_CHECKS.join(", ")}.\n`;
}

export function buildProgram(io: Io, setExit: (code: number) => void): Command {
  const program = new Command("ebill")
    .description("Build apps and templates for the eBillAddress Marketplace.")
    .version(cliVersion(), "-v, --version", "Print the CLI version.")
    .enablePositionalOptions()
    .configureOutput({ writeOut: io.stdout, writeErr: io.stderr })
    .exitOverride();

  const context: Context = {
    stdout: io.stdout,
    stderr: io.stderr,
    place: { env: io.env ?? process.env, configDir: io.configDir },
    fetch: io.fetch ?? globalThis.fetch.bind(globalThis),
    sleep: io.sleep ?? ((ms: number) => wait(ms)),
    fail: () => {
      setExit(EXIT.failed);
    },
  };
  const folder = (dir: string): string => resolve(io.cwd, dir);

  const checkOptions = { localHttp: isLocalApi(context.place) };
  const env = io.env ?? process.env;
  /** Every check: the files', then for a template in the template format, its design's and the stress checks. */
  const allChecks = async (dir: string): Promise<{ failures: Failure[]; notes: string[] }> => {
    const failures = await validateApp(dir, checkOptions);
    if (failures.length > 0) return { failures, notes: [] };
    return templateChecks(dir, env);
  };
  const runValidation = async (dir: string): Promise<boolean> => {
    const { failures, notes } = await allChecks(dir);
    for (const note of notes) io.stdout(`${note}\n`);
    const where = relative(io.cwd, dir) || ".";
    if (failures.length === 0) {
      io.stdout(`${APP_FILE} and ${LISTING_FILE} in ${where}: no problems found.\n`);
    } else {
      io.stderr(`${String(failures.length)} problem${failures.length === 1 ? "" : "s"} in ${where}:\n\n${formatFailures(failures)}\n`);
    }
    io.stdout(skippedNote());
    return failures.length === 0;
  };

  program
    .command("login")
    .description("Sign in to eBill as your organisation: you approve a code in eBill's web app.")
    .action(() => login(context));
  program
    .command("logout")
    .description("Forget the sign-in kept on this computer.")
    .action(() => logout(context));

  const app = program.command("app").description("Create, check and ship an app.").enablePositionalOptions();

  app
    .command("init")
    .description(`Create ${INIT_FILES.join(", ")} in a folder.`)
    .argument("[dir]", "folder to create the app in", ".")
    .option("--handle <handle>", "app handle (default: from the folder name)")
    .option("--template", "a template app in the template format: a starter design (design/, plain HTML and CSS) and the template.json it compiles to")
    .option(
      "--format <format>",
      "with --template: an early format instead, 1 or 2, removed before launch (default: 1 for an invoice's, 2 for a payslip's or a letter's)",
      parseFormat,
    )
    .option("--kind <kind>", "with --template: an early format's kind: invoice (and receipt, the default), payslip, or letter (and agreement)")
    .action(async (dir: string, options: { handle?: string; template?: boolean; format?: number; kind?: string }) => {
      try {
        const result = await initApp(folder(dir), options);
        const where = relative(io.cwd, result.dir) || ".";
        const shown = result.files.filter((file) => !file.startsWith("design/fonts/"));
        const fonts = result.files.length - shown.length;
        io.stdout(
          `Created in ${where}:\n${shown.map((file) => `  ${file}\n`).join("")}${fonts > 0 ? `  design/fonts/ (eBill's fonts, ${String(fonts)} files)\n` : ""}\nNext: put your client id in ${APP_FILE}, then run "ebill app validate".\n` +
            (fonts > 0 ? 'Design in design/, then "ebill app preview" to see it compiled, and "ebill app compile" to write template.json.\n' : ""),
        );
      } catch (error) {
        if (error instanceof InitConflictError || error instanceof TypeError) {
          io.stderr(`${error.message}\nNothing was written.\n`);
          setExit(EXIT.failed);
          return;
        }
        throw error;
      }
    });

  app
    .command("validate")
    .description(`Check ${APP_FILE} and ${LISTING_FILE}.`)
    .argument("[dir]", "app folder", ".")
    .option("--json", "print the result as JSON")
    .action(async (dir: string, options: { json?: boolean }) => {
      const target = folder(dir);
      if (options.json) {
        const { failures, notes } = await allChecks(target);
        io.stdout(`${JSON.stringify({ ok: failures.length === 0, failures, skipped: SKIPPED_CHECKS, notes }, null, 2)}\n`);
        if (failures.length > 0) setExit(EXIT.failed);
        return;
      }
      if (!(await runValidation(target))) setExit(EXIT.failed);
    });

  /** Runs `work` with the design compiled; tells the developer what could not be carried, or that there is no browser. */
  const withCompiled = async (
    dir: string,
    work: (compiled: Awaited<ReturnType<typeof compileProject>>, browser: Awaited<ReturnType<typeof openBrowser>>) => Promise<void>,
  ): Promise<void> => {
    let browser: Awaited<ReturnType<typeof openBrowser>>;
    try {
      browser = await openBrowser(env);
    } catch (error) {
      if (!(error instanceof NoBrowserError)) throw error;
      io.stderr(`${error.message}\n`);
      setExit(EXIT.unavailable);
      return;
    }
    try {
      const compiled = await compileProject(dir, { browser, env });
      await work(compiled, browser);
    } catch (error) {
      if (!(error instanceof DesignError)) throw error;
      io.stderr(`${error.message}\n`);
      setExit(EXIT.failed);
    } finally {
      await browser.close();
    }
  };

  app
    .command("compile")
    .description("Compile a template's design (design/, plain HTML and CSS) into template.json, the only file eBill receives.")
    .argument("[dir]", "template folder", ".")
    .action(async (dir: string) => {
      const target = folder(dir);
      await withCompiled(target, async (compiled) => {
        if (compiled.problems.length > 0) {
          io.stderr(
            `${String(compiled.problems.length)} thing${compiled.problems.length === 1 ? "" : "s"} in the design cannot be carried:\n\n${formatProblems(compiled)}\ntemplate.json was not written.\n`,
          );
          setExit(EXIT.failed);
          return;
        }
        const path = await writeTemplate(target, compiled);
        const statics = validateTemplateFormat(compiled.template);
        if (statics.length > 0) {
          io.stderr(
            `Wrote ${relative(io.cwd, path) || path}, but eBill's checks refuse it:\n\n${formatFailures(statics)}\nChange the design, then compile again.\n`,
          );
          setExit(EXIT.failed);
          return;
        }
        io.stdout(
          `Wrote ${relative(io.cwd, path) || path} from ${compiled.design.kinds.map(({ kind }) => `design/${kind}.html`).join(", ")}. Run "ebill app validate" before you deploy.\n`,
        );
      });
    });

  app
    .command("preview")
    .description("Show a template's design beside the compiled template, with every sample and stress document.")
    .argument("[dir]", "template folder", ".")
    .action(async (dir: string) => {
      const target = folder(dir);
      await withCompiled(target, async (compiled, browser) => {
        const result = await writePreview(target, compiled.design, compiled, browser);
        if (compiled.problems.length > 0) {
          io.stderr(
            `${String(compiled.problems.length)} thing${compiled.problems.length === 1 ? "" : "s"} in the design cannot be carried:\n\n${formatProblems(compiled)}\n`,
          );
          setExit(EXIT.failed);
        }
        if (result.failing > 0) setExit(EXIT.failed);
        io.stdout(
          `Preview: ${result.index}\n${result.failing > 0 ? `${String(result.failing)} sample${result.failing === 1 ? "" : "s"} did not pass eBill's checks: what each found is listed under its drawing.\n` : ""}`,
        );
      });
    });

  app
    .command("samples")
    .description("List a sample document's values, to type into a template's design where each fact goes.")
    .argument("[kind]", `the kind: ${KINDS.join(", ")}`, "invoice")
    .option("--sample <name>", "a variant or stress document rather than the full sample")
    .action((kind: string, options: { sample?: string }) => {
      if (!KINDS.includes(kind as Kind)) {
        io.stderr(`"${kind}" is not a kind of document: use ${KINDS.join(", ")}.\n`);
        setExit(EXIT.failed);
        return;
      }
      try {
        io.stdout(describeSample(kind as Kind, options.sample));
      } catch (error) {
        if (!(error instanceof TypeError)) throw error;
        io.stderr(`${error.message}\n`);
        setExit(EXIT.failed);
      }
    });

  app
    .command("fonts")
    .description("List the faces of eBill's font catalogue, or add some to a template's design (design/fonts/), fetched at the commit eBill pins.")
    .argument("[faces...]", "faces to add, by id: geist/600, eb-garamond/400/italic")
    .option("--dir <dir>", "template folder", ".")
    .action(async (faces: string[], options: { dir: string }) => {
      if (faces.length === 0) {
        io.stdout(
          `eBill's font catalogue (add a face with "ebill app fonts <id>"):\n${catalogueIds()
            .map((id) => `  ${id}\n`)
            .join("")}`,
        );
        return;
      }
      try {
        const written = await addCatalogueFaces(resolve(folder(options.dir), DESIGN_DIR), faces, context.fetch);
        io.stdout(
          `Added ${faces.join(", ")}:\n${written.map((file) => `  ${DESIGN_DIR}/${file}\n`).join("")}Name each by its family in your CSS; ${DESIGN_DIR}/fonts/fonts.css has its @font-face.\n`,
        );
      } catch (error) {
        io.stderr(`${error instanceof Error ? error.message : String(error)}\n`);
        setExit(EXIT.failed);
      }
    });

  app
    .command("dev")
    .description("Install the folder's app, checked but not reviewed, in your developer account, and sign its server in.")
    .option("--dir <dir>", "app folder", ".")
    .option("--port <port>", "port your local server listens on, for the tunnel eBill reaches it through", parsePort, 3000)
    .action((options: { dir: string; port: number }) => dev(context, folder(options.dir), options.port));

  app
    .command("deploy")
    .description("Push the version in ebill.app.toml through eBill's checks. It waits for review, and is not released until you run release.")
    .option("--version <version>", "the version you mean to push: refused unless ebill.app.toml says the same", parseVersion)
    .option("--dir <dir>", "app folder", ".")
    .action(async (options: { version?: string; dir: string }) => {
      if (!(await runValidation(folder(options.dir)))) {
        setExit(EXIT.failed);
        return;
      }
      await deploy(context, folder(options.dir), options.version);
    });

  app
    .command("versions")
    .description("List the app's versions and where review has them.")
    .option("--dir <dir>", "app folder", ".")
    .action((options: { dir: string }) => versions(context, folder(options.dir)));

  app
    .command("release")
    .description("Release a version eBill approved. Installations move to it unless it asks for more than they granted.")
    .argument("<version>", "approved version, x.y.z", parseVersion)
    .option("--dir <dir>", "app folder", ".")
    .action((version: string, options: { dir: string }) => release(context, folder(options.dir), version, false));

  app
    .command("rollback")
    .description("Release an earlier version again, one that was released before.")
    .argument("<version>", "version released before, x.y.z", parseVersion)
    .option("--dir <dir>", "app folder", ".")
    .action((version: string, options: { dir: string }) => release(context, folder(options.dir), version, true));

  app
    .command("status")
    .description("Show the live version and what waits for review.")
    .option("--dir <dir>", "app folder", ".")
    .action((options: { dir: string }) => status(context, folder(options.dir)));

  return program;
}

/** Run the CLI with arguments after the command name. Resolves to the exit code. */
export async function run(argv: string[], io: Io): Promise<number> {
  let code: number = EXIT.ok;
  const program = buildProgram(io, (next) => (code = next));
  try {
    await program.parseAsync(argv, { from: "user" });
  } catch (error) {
    if (error instanceof CommanderError) return error.exitCode;
    throw error;
  }
  return code;
}
