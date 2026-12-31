import { randomBytes } from "node:crypto";
import type { PGlite } from "@electric-sql/pglite";
import { addHuman, addKey, support } from "./callers.ts";
import type { Check } from "./check.ts";
import { handler } from "./http.ts";
import { migrate } from "./migrate.ts";
import { pgliteSql } from "./pglite.ts";
import { listen } from "./server.ts";

const period = String.raw`(?:mon|tues|wednes|thurs|fri|satur|sun)day|january|february|march|april|may|june|july|august|september|october|november|december|spring|summer|autumn|winter`;
const promise = new RegExp(
  [
    String.raw`[$€£] ?\d`,
    String.raw`\b(?:tomorrow|tonight|later today)\b`,
    String.raw`\b(?:this|next|coming) (?:week|weekend|month|quarter|year|${period})\b`,
    String.raw`\b(?:by|on|before|until|within|in|around|early|late|mid) (?:the )?(?:\d|(?:an?|one|two|three|a few|a couple of) (?:hour|day|week|month)|${period})`,
    String.raw`\b(?:end|middle|start|beginning) of (?:the |this |next )?(?:day|week|month|quarter|year|${period})`,
  ].join("|"),
  "i",
);

/** A check to try things with: an answer that seems to promise a day, a time or a price needs approval. */
export const noPromises: Check = (answer) => Promise.resolve(promise.test(answer.text ?? "") ? { passed: false, why: "seems to promise a day, a time or a price" } : { passed: true });

export type DevOptions = {
  /** The path of the app's that `support` is served at, such as "/ask-us-support". */
  at: string;
  check?: Check;
};

/**
 * An ask-us to try things with, on a Postgres in memory: `devAskUs(new PGlite(), { at: "/ask-us-support" })`. It has one agent and
 * one human on support, and is gone when the app stops. `support` answers anyone with how to sign in as them, so never put it where
 * people's own words are kept.
 */
export async function devAskUs(db: PGlite, { at, check = noPromises }: DevOptions) {
  const sql = pgliteSql(db);
  await migrate(sql);
  const shows = [...support, { type: "reporter" as const }];
  const password = randomBytes(9).toString("base64url");
  const key = await addKey(sql, { type: "app", name: "app" });
  const helper = await addKey(sql, { type: "agent support", name: "helper", shows });
  await addHuman(sql, { name: "sam", password, shows });
  const handle = handler(sql, { check });
  const running = await listen(handle, 0);
  return {
    /** For the app's side: `askUs({ url, key })`. */
    url: `http://localhost:${String(running.port)}`,
    key,
    /** Support's side, for the app to serve at `at`. That address itself says who is on support and how to sign in. */
    support(request: Request): Promise<Response> {
      const { protocol, host, pathname, search } = new URL(request.url);
      const origin = `${request.headers.get("x-forwarded-proto") ?? protocol.slice(0, -1)}://${host}`;
      const path = pathname.slice(at.length);
      if (path === "" || path === "/") return Promise.resolve(new Response(handout(origin + at, helper, password), { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } }));
      return handle(new Request(origin + (path === "/guide" ? "/" : path) + search, request));
    },
    close: async () => {
      await running.close();
      await sql.close();
    },
  };
}

const handout = (at: string, helper: string, password: string) => `ask-us, to try. Everything in it is gone when the app stops.

What people say through the app comes in here. To answer, be one of these two, or give this page to an agent that is:

  helper   an agent    Authorization: Bearer ${helper}
  sam      a human     curl -u sam:${password}

  How it works         ${at}/guide
  What waits for sam   curl -u sam:${password} '${at}/threads?waitingOn=me'

Every path in the guide goes after ${at}. An answer from helper that seems to promise a day, a time or a price needs approval from sam.
`;
