import { setTimeout as wait } from "node:timers/promises";
import { z } from "zod";
import { Known, reach, wrongWith, type Copy, type Reporter } from "./reach.ts";

const Actor = z.object({
  identity: z.object({ provider: z.string(), id: z.string() }),
  type: z.enum(["reporter", "agent support", "human support"]),
  name: z.string().optional(),
  role: z.string().optional(),
  ref: z.string().optional(),
});
const Entry = z.object({
  id: z.uuid(),
  at: z.coerce.date(),
  actor: Actor,
  text: z.string().optional(),
  refs: z.array(z.object({ kind: z.string(), ref: z.string() })).optional(),
  data: z.record(z.string(), z.unknown()).optional(),
  to: z.array(z.string()).optional(),
});
const Listed = z.object({ id: z.uuid(), news: z.boolean(), messages: z.number(), first: Entry, last: Entry });
const Thread = z.object({ id: z.uuid(), news: z.boolean(), log: z.array(Entry) });

/** An entry, as the reporter is sent it. `to` is on their own: who has it. */
export type Entry = z.infer<typeof Entry>;
/** A thread in a list: its first and last entry, and how many there are. */
export type Listed = z.infer<typeof Listed>;
export type Thread = z.infer<typeof Thread>;

export type Message = {
  /**
   * A UUID that whoever writes the message makes up for it, before it's sent: a form when it opens, and not when its button is pressed. However often
   * it's sent with the same one, it's kept once.
   */
  id: string;
  /** The thread to add to. Left out, it starts one. */
  thread?: string;
  text?: string;
  refs?: { kind: string; ref: string }[];
  data?: Record<string, unknown>;
  /** Who should act next: "support", or someone who answered in the thread, by name. Left out, support. Empty when nothing more is needed. */
  to?: string[];
};

// What an app passes in, which in JavaScript can be anything. An id that isn't one never becomes part of an address.
const Id = z.uuid();
const Message = z.strictObject({
  id: Id, thread: Id.optional(), text: z.string().optional(), refs: z.array(z.object({ kind: z.string(), ref: z.string() })).optional(),
  data: z.record(z.string(), z.unknown()).optional(), to: z.array(z.string()).optional(),
});
const unusable = (what: string, error: z.ZodError): Failed => ({ ok: false, code: "invalid", message: `${what} ${error.issues.map(({ path, message }) => [path.join("."), message].filter(Boolean).join(": ")).join(". ")}` });

export type Failed = { ok: false; code: string; message: string; retryAt?: Date };
export type Result<T> = { ok: true; value: T } | Failed;

const Refusal = z.object({ error: z.object({ code: z.string(), message: z.string(), retryAt: z.coerce.date().optional() }) });
const unreachable: Failed = { ok: false, code: "unreachable", message: "ask-us can't be reached. Try again in a while." };

/** The app's side of ask-us, always for one reporter. Runs on the app's server, since it holds the key. Never throws. */
export function askUs(copy: Copy) {
  return {
    for(reporter: Reporter) {
      const { data: who, error } = Known.safeParse(reporter);
      const call = async <T>(method: string, path: string, answer: (body: unknown) => T, body?: object): Promise<Result<T>> =>
        who ? twice(() => once(copy, who, method, path, answer, body)) : { ok: false, code: "invalid", message: `The app has to say who this is for, and what it said can't be used, so nothing was sent or read. ${wrongWith(error)}` };
      return {
        /** Starts a thread, or adds to one. `since` is what the others wrote since their message before: they may not have read it. */
        async send(message: Message): Promise<Result<{ thread: string; entry: Entry; since: Entry[] }>> {
          const { data, error } = Message.safeParse(message);
          if (error) return unusable("Nothing was sent: the app gave something that can't be.", error);
          const { id, thread, ...said } = data;
          const body = { id, ...said };
          if (thread !== undefined) return call("POST", `/threads/${thread}/log`, (kept) => ({ thread, ...z.object({ entry: Entry, since: z.array(Entry) }).parse(kept) }), body);
          return call("POST", "/threads", (kept) => {
            const started = z.object({ thread: Thread }).parse(kept).thread;
            return { thread: started.id, entry: Entry.parse(started.log.find((e) => e.id === id)), since: [] };
          }, body);
        },
        /** Theirs, the latest first. With `news`, only those where someone wrote since they last did. */
        threads({ news = false }: { news?: boolean } = {}): Promise<Result<Listed[]>> {
          return call("GET", `/threads?sortBy=latestLastLog${news ? "&news=true" : ""}`, (body) => z.object({ threads: z.array(Listed) }).parse(body).threads);
        },
        /** One of theirs, with its whole log. */
        async thread(given: string): Promise<Result<Thread>> {
          const { data: id, error } = Id.safeParse(given);
          if (error) return unusable("That isn't a thread's id.", error);
          return call("GET", `/threads/${id}`, (body) => z.object({ thread: Thread }).parse(body).thread);
        },
        /** Deletes everything of theirs. */
        forget(): Promise<Result<undefined>> {
          return call("DELETE", "/reporter", () => undefined);
        },
      };
    },
  };
}

/** Tries a failure once more. It's safe: the id is the same, so what was kept the first time isn't kept again. */
async function twice<T>(attempt: () => Promise<Result<T>>): Promise<Result<T>> {
  const first = await attempt();
  if (first.ok || (first.code !== "unreachable" && first.code !== "broken")) return first;
  await wait(200);
  return attempt();
}

async function once<T>(copy: Copy, reporter: Known, method: string, path: string, answer: (body: unknown) => T, body?: object): Promise<Result<T>> {
  try {
    const response = await reach(copy, reporter, method, path, body && JSON.stringify(body));
    const text = await response.text();
    if (response.ok) return { ok: true, value: answer(response.status === 204 ? undefined : JSON.parse(text)) };
    const { code, message, retryAt } = Refusal.parse(JSON.parse(text)).error;
    return { ok: false, code, message, ...(retryAt && { retryAt }) };
  } catch {
    return unreachable;
  }
}
