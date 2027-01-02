// Checks that a version tag can be published, and prints what changed in it: node scripts/release.mts v0.2.0
// Ours, and not one of the copies from devtools. .github/workflows/publish.yml runs it.
import { readFileSync } from "node:fs";
import { z } from "zod";

const Package = z.object({ version: z.string() });
const Lock = Package.extend({ packages: z.object({ "": Package }) });

/** That version's part of CHANGELOG.md. It throws when the tag, the package and the notes don't say the same. */
export function notes(tag: string, itself: z.infer<typeof Package>, lock: z.infer<typeof Lock>, changes: string): string {
  const { version } = itself;
  if (tag !== `v${version}`) throw new Error(`package.json says ${version}, and the tag is ${tag}.`);
  for (const locked of [lock.version, lock.packages[""].version]) if (locked !== version) throw new Error(`package-lock.json says ${locked}, and package.json ${version}. Run npm install.`);
  const part = changes.split(/^## /m).slice(1).find((p) => p.split("\n")[0]?.trim() === version);
  const said = part?.slice(part.indexOf("\n")).trim();
  if (!said) throw new Error(`CHANGELOG.md says nothing about ${version}.`);
  return said;
}

if (import.meta.main) {
  const read = (name: string) => readFileSync(new URL(`../${name}`, import.meta.url), "utf8");
  try {
    console.log(notes(process.argv[2] ?? "no tag", Package.parse(JSON.parse(read("package.json"))), Lock.parse(JSON.parse(read("package-lock.json"))), read("CHANGELOG.md")));
  } catch (error) {
    console.error(error instanceof Error ? error.message : "It couldn't be checked.");
    process.exitCode = 1;
  }
}
