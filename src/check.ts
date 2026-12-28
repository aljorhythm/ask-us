import { z } from "zod";
import type { Actor } from "./actor.ts";
import type { NewEntry, Shown } from "./entry.ts";

/** What the app's check is given: the answer as an agent wrote it, before it's kept. */
export type Answer = Pick<NewEntry, "id" | "text" | "refs" | "data"> & { actor: Actor };
export type WholeThread = { id: string; reporter: Actor; log: Shown[] };
export type Verdict = { passed: boolean; why?: string | undefined };

/** The app's own function: whether an agent's answer may go to the reporter without a human. */
export type Check = (answer: Answer, thread: WholeThread) => Promise<Verdict>;

const Verdict = z.object({ passed: z.boolean(), why: z.string().optional() });
const longestWait = 30_000;

/** What the check says. When in doubt it holds: no answer in time, an error, or an answer that isn't one. */
export async function verdict(check: Check, answer: Answer, thread: WholeThread, wait = longestWait): Promise<Verdict> {
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<Verdict>((resolve) => {
    timer = setTimeout(() => { resolve({ passed: false, why: "the check took too long" }); }, wait);
  });
  try {
    const { passed, why } = Verdict.parse(await Promise.race([Promise.resolve(check(answer, thread)), late]));
    // Postgres can't keep a null or half a character.
    return { passed, ...(why ? { why: why.replaceAll("\0", "").toWellFormed().slice(0, 1000) } : {}) };
  } catch (error) {
    // Its name, and not its message: that can hold what someone wrote.
    console.error("ask-us: the check failed:", error instanceof Error ? error.name : "not an error");
    return { passed: false, why: "the check failed" };
  } finally {
    clearTimeout(timer);
  }
}
