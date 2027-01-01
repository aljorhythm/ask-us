// What the page asks the app for. Each answer is parsed.
import { z } from "zod";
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
  let got: unknown;
  try {
    response = await (body ? fetch(`/app/api${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }) : fetch(`/app/api${path}`));
    got = await response.json();
  } catch {
    throw new Refused(0, "ask-us can't be reached. It's tried again by itself.");
  }
  if (!response.ok) {
    const { code, message } = Refusal.parse(got).error;
    throw new Refused(response.status, message, code);
  }
  return what.parse(got);
}

export type Show = "waiting" | "all";
const Threads = z.object({ threads: z.array(Listed), more: z.boolean() });

export const me = () => ask("/me", z.object({ name: z.string(), signOut: z.boolean() }));
export const threads = (show: Show) => ask(show === "all" ? "/threads?sortBy=latestLastLog" : "/threads?waitingOn=me", Threads);
export const thread = async (id: string) => (await ask(`/threads/${id}`, z.object({ thread: Whole }))).thread;

/** An answer in their own words, or the id of one to let out. `id` is made once for each, so sent again it's the same one. `after` is the last entry they read. */
export type Written = { id: string; after: string } & ({ text: string } | { approve: string });
const everyone = [{ type: "reporter" }, { type: "agent support" }, { type: "human support" }];
export const write = (thread: string, written: Written) => ask(`/threads/${thread}/log`, z.object({ entry: z.object({ id: z.string() }) }), "text" in written ? { ...written, view: everyone } : written);
