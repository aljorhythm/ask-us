// The package as an app installs it: packed, put in another project's node_modules, imported by its names and typechecked there.
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterAll, beforeAll, expect, test } from "vitest";
import { z } from "zod";

const root = join(import.meta.dirname, "..");
const app = mkdtempSync(join(tmpdir(), "ask-us-package-"));
const installed = join(app, "node_modules/ask-us");
const run = (command: string, ...args: string[]) => execFileSync(command, args, { cwd: app, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });

const uses = `import { askUs } from "ask-us";
import { askUsMcp, feedbackTools, supportTools } from "ask-us/mcp";
import { devAskUs } from "ask-us/dev";
import { askUsProxy } from "ask-us/proxy";
import { supportPage } from "ask-us/page";
import { createAskUs } from "ask-us/server";

const copy = { url: "http://localhost:1", key: "k", reporter: () => ({ id: "u2" }) };
const feedback = askUs(copy);
const added: string[] = [];
feedbackTools({ registerTool: (name: string) => added.push(name) }, { feedback, reporter: { id: "u2" } });
supportTools({ registerTool: (name: string) => added.push(name) }, { as: createAskUs({ database: "postgres://localhost/none" }).support({ id: "1", name: "Sam" }) });
const sent = await feedback.for({ id: "u2" }).send({ id: "3f0c2a52-6f0e-4b7e-9f0a-2d1c5b8a7e11", text: "Hello." });
// @ts-expect-error a key is needed: this fails if the types got lost on the way
export const noKey = () => askUs({ url: "http://localhost:1" });
// As the README and the guide say it, with a setting that TypeScript can't know is there.
export const asTheReadmeSays = () => createAskUs({ database: process.env.DATABASE_URL });
export const asTheGuideSays = () => createAskUs({
  database: process.env.DATABASE_URL,
  check: async (answer, thread) => (/\\d/.test(answer.text ?? "") ? { passed: false, why: "has a number in it" } : { passed: true }),
});
const page = supportPage({ at: "/support", app: "Charts" });
const sam = { name: "Sam", as: createAskUs({ database: "postgres://localhost/none" }).support({ id: "1", name: "Sam" }) };
const html = await (await page(new Request("http://localhost/support"), sam)).text();
const script = /src="([^"]+)"/.exec(html)?.[1] ?? "";
console.log((await page(new Request(new URL(script, "http://localhost")), sam)).status);
console.log(added.join(), sent.ok, typeof askUsMcp(copy), typeof askUsProxy(copy), typeof devAskUs, typeof askUs(createAskUs({ database: "postgres://localhost/none" })).for);
`;

beforeAll(() => {
  mkdirSync(installed, { recursive: true });
  execFileSync("npm", ["pack", "--silent", "--pack-destination", app], { cwd: root, stdio: "ignore" });
  const { version, dependencies } = z.object({ version: z.string(), dependencies: z.record(z.string(), z.string()) }).parse(JSON.parse(readFileSync(join(root, "package.json"), "utf8")));
  execFileSync("tar", ["-xzf", join(app, `ask-us-${version}.tgz`), "-C", installed, "--strip-components=1"]);
  // Only what npm would install with it: a package that is needed, and only listed for development, is missing here too.
  for (const name of Object.keys(dependencies)) {
    const link = join(installed, "node_modules", name);
    mkdirSync(dirname(link), { recursive: true });
    symlinkSync(join(root, "node_modules", name), link);
  }
  writeFileSync(join(app, "package.json"), '{ "type": "module" }');
  writeFileSync(join(app, "app.ts"), uses);
}, 120_000);
afterAll(() => { rmSync(app, { recursive: true }); });

test("its names can be imported, and what they give works", () => {
  expect(run("node", "app.ts")).toBe("200\ntell_the_makers,any_news,support_inbox,support_note,support_answer,support_approve false function function function function\n");
});

const typecheck = (file: string, ...more: string[]) =>
  run(process.execPath, join(root, "node_modules/typescript/bin/tsc"), "--noEmit", "--strict", "--target", "ES2024", "--module", "nodenext", ...more, "--typeRoots", join(root, "node_modules/@types"), "--types", "node", file);

test("it brings its types", () => {
  expect(typecheck("app.ts", "--skipLibCheck")).toBe("");
}, 60_000);

test("its types need nothing it doesn't bring, for an app that checks its libraries' too", () => {
  // Without ask-us/dev: PGlite's own types don't pass.
  writeFileSync(join(app, "strict.ts"), ["", "/mcp", "/page", "/proxy", "/server"].map((path, n) => `export * as part${String(n)} from "ask-us${path}";\n`).join(""));
  expect(typecheck("strict.ts")).toBe("");
}, 60_000);

test("it has the command, and the tables", () => {
  expect(run("node", join(installed, "dist/cli.js"))).toContain("ask-us start");
  expect(readdirSync(join(installed, "dist/migrations")).sort()).toEqual(readdirSync(join(root, "src/migrations")).sort());
  expect(readdirSync(installed).sort()).toEqual(["LICENSE", "README.md", "dist", "node_modules", "package.json"]);
});
