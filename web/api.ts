// What the page asks the app for. Each answer is parsed.
import { z } from "zod";
import { at } from "./at.ts";
import { Listed, Refusal, Whole } from "../src/support-reads.ts";

/** Why something isn't shown, in words for whoever reads it. */
export class Refused extends Error {
  readonly status: number;
  readonly code: string | undefined;
  constructor(status: number, message: string, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function ask<T>(path: string, what: z.ZodType<T>, body?: object): Promise<T> {
  let response: Response;
  try {
    response = await (body ? fetch(`${at()}/api${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }) : fetch(`${at()}/api${path}`));
  } catch {
    throw new Refused(0, "The app can't be reached. It's tried again by itself.");
  }
  // The app the page is in may refuse it first, in its own way, such as when they aren't signed in any more.
  const got: unknown = await response.json().catch(() => undefined);
  if (!response.ok) {
    const { code, message } = Refusal.safeParse(got).data?.error ?? { code: undefined, message: "The app refused this, and didn't say why." };
    throw new Refused(response.status, message, code);
  }
  // Not an answer, but a page: where an app sends whoever it doesn't know, which is to sign in.
  if (got === undefined) throw new Refused(401, "Sign in first.");
  return what.parse(got);
}

export type Show = "waiting" | "all";
const Threads = z.object({ threads: z.array(Listed), more: z.boolean() });

export const me = () => ask("/me", z.object({ name: z.string(), app: z.string(), icon: z.string().optional(), signOut: z.string().optional() }));
export const threads = (show: Show) => ask(show === "all" ? "/threads?sortBy=latestLastLog" : "/threads?waitingOn=me", Threads);
export const thread = async (id: string) => (await ask(`/threads/${id}`, z.object({ thread: Whole }))).thread;

/** An answer in their own words, or the id of one to let out. `id` is made once for each, so sent again it's the same one. `after` is the last entry they read. */
export type Written = { id: string; after: string } & ({ text: string } | { approve: string });
const everyone = [{ type: "reporter" }, { type: "agent support" }, { type: "human support" }];
export const write = (thread: string, written: Written) => ask(`/threads/${thread}/log`, z.object({ entry: z.object({ id: z.string() }) }), "text" in written ? { ...written, view: everyone } : written);
