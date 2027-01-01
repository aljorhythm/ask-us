// What the page asks the app for. Each answer is parsed.
import { z } from "zod";
import { Listed, Refusal, Whole } from "../src/support-reads.ts";

/** Why something isn't shown, in words for whoever reads it. */
export class Refused extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function ask<T>(path: string, what: z.ZodType<T>): Promise<T> {
  let response: Response;
  let got: unknown;
  try {
    response = await fetch(`/app/api${path}`);
    got = await response.json();
  } catch {
    throw new Refused(0, "ask-us can't be reached. It's tried again by itself.");
  }
  if (!response.ok) throw new Refused(response.status, Refusal.parse(got).error.message);
  return what.parse(got);
}

export type Show = "waiting" | "all";
const Threads = z.object({ threads: z.array(Listed), more: z.boolean() });

export const me = () => ask("/me", z.object({ name: z.string(), signOut: z.boolean() }));
export const threads = (show: Show) => ask(show === "all" ? "/threads?sortBy=latestLastLog" : "/threads?waitingOn=me", Threads);
export const thread = async (id: string) => (await ask(`/threads/${id}`, z.object({ thread: Whole }))).thread;
