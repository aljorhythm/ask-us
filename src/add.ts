import { parseArgs } from "node:util";
import type { Match } from "./actor.ts";
import { addHuman, addKey, support, type Reaches } from "./callers.ts";
import type { Query } from "./sql.ts";

export const usage = `ask-us add app                                       a key for the app's server
ask-us add agent <name> [--shows support,reporter]   a key for an agent on support
ask-us add human <name> [--shows support,reporter]   asks for a password
                        [--reaches all|tagged]       every thread, as an agent unless told otherwise, or only those
                                                     they're tagged in by name, as a human`;

/** `ask-us add ...`: what to print, which is the new key if there is one. */
export async function add(sql: Query, args: string[], askPassword: () => Promise<string>): Promise<string> {
  const { positionals, values } = parseArgs({ args, allowPositionals: true, options: { shows: { type: "string", default: "support" }, reaches: { type: "string" } } });
  const [type, name, ...rest] = positionals;
  const shows = whoToShow(values.shows);
  const reaches = whatToReach(values.reaches);
  if (type === "app" && name === undefined) return addKey(sql, { type: "app", name: "app" });
  if (!name || rest.length > 0) throw new Error(usage);
  if (type === "agent") return addKey(sql, { type: "agent support", name, shows, ...reaches });
  if (type !== "human") throw new Error(usage);
  if (name.includes(":")) throw new Error("A username can't have a colon in it: it's what ends it when they sign in.");
  const password = await askPassword();
  if (password.length < 8) throw new Error("The password needs at least 8 characters.");
  await addHuman(sql, { name, password, shows, ...reaches });
  return `Added ${name}.`;
}

function whoToShow(shows: string): Match[] {
  if (shows === "support") return support;
  if (shows === "support,reporter") return [...support, { type: "reporter" }];
  throw new Error("--shows is support, or support,reporter.");
}

function whatToReach(reaches: string | undefined): { reaches?: Reaches } {
  if (reaches === undefined) return {};
  if (reaches === "all" || reaches === "tagged") return { reaches };
  throw new Error("--reaches is all, or tagged.");
}
