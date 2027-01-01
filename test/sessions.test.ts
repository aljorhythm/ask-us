// Several sessions of one agent share its key, and each says which it is, so that no two do the same work at once.
import { randomUUID } from "node:crypto";
import { beforeAll, beforeEach, expect, test } from "vitest";
import { z } from "zod";
import { addHuman, addKey, support } from "../src/callers.ts";
import { handler } from "../src/http.ts";
import type { Sql } from "../src/sql.ts";
import { testDb } from "./db.ts";

type Headers = Record<string, string>;
const toAll = [{ type: "reporter" as const }, ...support];
let sql: Sql;
let handle: (request: Request) => Promise<Response>;
let checked = 0;
let mina: Headers, sam: Headers, helper: Headers, other: Headers, one: Headers, two: Headers;

beforeAll(async () => {
  sql = await testDb();
  handle = handler(sql, { check: (answer) => { checked += 1; return Promise.resolve({ passed: !answer.text?.includes("Friday") }); } });
  mina = { authorization: `Bearer ${await addKey(sql, { type: "app", name: "app" })}`, "ask-us-reporter": "id=u2&name=Mina" };
  helper = { authorization: `Bearer ${await addKey(sql, { type: "agent support", name: "helper", shows: toAll })}` };
  other = { authorization: `Bearer ${await addKey(sql, { type: "agent support", name: "other", shows: toAll })}`, "ask-us-session": "one" };
  await addHuman(sql, { name: "Sam", password: "correct horse", shows: toAll, reaches: "all" });
  sam = { authorization: `Basic ${btoa("Sam:correct horse")}` };
  one = { ...helper, "ask-us-session": "one" };
  two = { ...helper, "ask-us-session": "two" };
}, 60_000);
beforeEach(async () => { await sql.query("DELETE FROM ask_us.threads"); checked = 0; });

const Body = z.object({
  thread: z.looseObject({ id: z.string(), taken: z.unknown().optional(), log: z.array(z.looseObject({ id: z.string(), actor: z.unknown() })) }).nullable().optional(),
  error: z.object({ code: z.string(), message: z.string(), retryAt: z.coerce.date().optional() }).optional(),
});
async function call(who: Headers, method: string, path: string, body?: object) {
  const response = await handle(new Request(`http://ask-us.test${path}`, { method, headers: who, ...(body && { body: JSON.stringify({ id: randomUUID(), ...body }) }) }));
  const text = await response.text();
  return { status: response.status, text, ...Body.parse(JSON.parse(text)) };
}
const ask = async (text: string) => (await call(mina, "POST", "/threads", { text })).thread?.id ?? "";
const next = async (who: Headers) => (await call(who, "POST", "/threads/next")).thread?.id;
const last = async (thread: string) => (await call(sam, "GET", `/threads/${thread}`)).thread?.log.at(-1)?.id;
const reply = async (who: Headers, thread: string, text: string, more = {}) => call(who, "POST", `/threads/${thread}/log`, { after: await last(thread), text, view: toAll, ...more });
const minutesLeft = async (thread: string) => z.tuple([z.object({ left: z.coerce.number() })]).parse(await sql.query("SELECT extract(epoch FROM taken_until - now()) / 60 AS left FROM ask_us.threads WHERE id = $1", [thread]))[0].left;
const later = (thread: string, minutes: number) => sql.query("UPDATE ask_us.threads SET taken_until = taken_until - make_interval(mins => $2) WHERE id = $1", [thread, minutes]);

test("each session gets a thread of its own, the longest wait first, with its whole log, and nothing when there are no more", async () => {
  const [first, second] = [await ask("My chart is empty."), await ask("Dark mode?")];
  const taken = await call(one, "POST", "/threads/next");
  expect([taken.status, taken.thread?.id, taken.thread?.log.length]).toEqual([200, first, 1]);
  expect(await next(two)).toBe(second);
  const none = await call(other, "POST", "/threads/next");
  expect([none.status, none.thread]).toEqual([200, null]);
});

test("asking again from the same session gives the same thread", async () => {
  const first = await ask("My chart is empty.");
  await ask("Dark mode?");
  expect([await next(one), await next(one)]).toEqual([first, first]);
});

test("the same session id from another agent is another session", async () => {
  const [first, second] = [await ask("My chart is empty."), await ask("Dark mode?")];
  expect([await next(one), await next(other)]).toEqual([first, second]);
});

test("whoever else on support is an agent can't write in it meanwhile, and is told who has it and until when", async () => {
  const thread = await ask("My chart is empty.");
  await next(one);
  for (const who of [two, other, helper]) {
    for (const body of [{ text: "Fixed." , view: toAll, after: await last(thread) }, { text: "I'm on it." }]) {
      const { status, error } = await call(who, "POST", `/threads/${thread}/log`, body);
      expect([status, error?.code]).toEqual([409, "taken"]);
      expect(error?.message).toContain("helper");
      const wait = (error?.retryAt?.getTime() ?? 0) - Date.now();
      expect(wait > 4 * 60_000 && wait <= 5 * 60_000 + 5000).toBe(true);
    }
  }
  expect(checked).toBe(0); // the app's check isn't asked about what can't be kept
  expect((await reply(one, thread, "Fixed.")).status).toBe(201);
});

test("a human and the reporter can always write", async () => {
  const thread = await ask("My chart is empty.");
  await next(one);
  expect((await call(mina, "POST", `/threads/${thread}/log`, { text: "Since Monday." })).status).toBe(201);
  expect((await reply(sam, thread, "I have it.")).status).toBe(201);
  // Sam acted for everyone on support, so the session has nothing left to do there.
  expect((await reply(two, thread, "And it's fixed.")).status).toBe(201);
});

test("its answer lets go of it, one that needs approval too, and so does handing it on", async () => {
  for (const entry of [{ text: "Fixed." }, { text: "By Friday." }, { text: "Yours?", view: undefined, after: undefined, to: ["Sam"] }]) {
    const thread = await ask("My chart is empty.");
    expect(await next(one)).toBe(thread);
    expect((await reply(one, thread, entry.text, entry)).status).toBe(201);
    expect((await call(two, "POST", `/threads/${thread}/log`, { text: "Noted." })).status).toBe(201);
  }
});

test("a note of its own, or more from the reporter, doesn't", async () => {
  const thread = await ask("My chart is empty.");
  await next(one);
  await call(one, "POST", `/threads/${thread}/log`, { text: "A skipped day does it." });
  await call(mina, "POST", `/threads/${thread}/log`, { text: "Since Monday." });
  expect((await reply(two, thread, "Fixed.")).error?.code).toBe("taken");
});

test("it has five minutes, which start again with each call it makes about the thread, and with nobody else's", async () => {
  const thread = await ask("My chart is empty.");
  await next(one);
  for (const again of [() => call(one, "GET", `/threads/${thread}`), () => call(one, "POST", `/threads/${thread}/log`, { text: "Looking." }), () => next(one)]) {
    await later(thread, 3);
    await call(two, "GET", `/threads/${thread}`);
    await call(sam, "POST", `/threads/${thread}/log`, { text: "Any idea?" });
    expect(await minutesLeft(thread)).toBeLessThan(2.1);
    await again();
    expect(await minutesLeft(thread)).toBeGreaterThan(4.9);
  }
  await later(thread, 5);
  expect(await next(two)).toBe(thread);
  expect((await reply(one, thread, "Fixed.")).error?.code).toBe("taken"); // it was away too long
});

test("sending again what was kept gives the first answer, also once someone else has the thread", async () => {
  const thread = await ask("My chart is empty.");
  await next(one);
  const entry = { id: randomUUID(), after: await last(thread), text: "Which one?", view: toAll, to: ["reporter", "support"] };
  expect((await call(one, "POST", `/threads/${thread}/log`, entry)).status).toBe(201);
  await later(thread, 5);
  expect(await next(two)).toBe(thread);
  expect((await call(one, "POST", `/threads/${thread}/log`, entry)).status).toBe(201);
});

test("only what waits on it is given, and only what it reaches", async () => {
  const thread = await ask("My chart is empty.");
  await call(sam, "POST", `/threads/${thread}/log`, { text: "Mine.", to: ["Sam"] });
  expect(await next(one)).toBeUndefined();
  const few = { authorization: `Bearer ${await addKey(sql, { type: "agent support", name: "few", shows: toAll, reaches: "tagged" })}`, "ask-us-session": "one" };
  const open = await ask("Dark mode?");
  expect(await next(few)).toBeUndefined();
  await call(sam, "POST", `/threads/${open}/log`, { text: "Yours.", to: ["few"] });
  expect(await next(one)).toBeUndefined();
  expect(await next(few)).toBe(open);
});

test("support sees who has it, and which session wrote what. The reporter sees neither", async () => {
  const thread = await ask("My chart is empty.");
  await next(one);
  await call(one, "POST", `/threads/${thread}/log`, { text: "Which one?", view: toAll, after: await last(thread), to: ["reporter", "support"] });
  for (const who of [sam, two]) {
    const read = await call(who, "GET", `/threads/${thread}`);
    expect(read.thread?.taken).toMatchObject({ by: "helper", session: "one" });
    expect(read.thread?.log.at(-1)?.actor).toMatchObject({ name: "helper", session: "one" });
    expect((await call(who, "GET", "/threads")).text).toContain('"taken":{"by":"helper","session":"one"');
  }
  for (const path of [`/threads/${thread}`, "/threads", "/threads?news=true"]) expect((await call(mina, "GET", path)).text).not.toMatch(/session|taken/);
  expect((await call(mina, "POST", `/threads/${thread}/log`, { text: "The first." })).text).not.toMatch(/session|taken/); // `since` has the answer
  await later(thread, 5);
  expect((await call(sam, "GET", `/threads/${thread}`)).text).not.toContain("taken");
});

test("a thread is taken by a session of an agent, and nothing stands in for one", async () => {
  await ask("My chart is empty.");
  const without = await call(helper, "POST", "/threads/next");
  expect([without.status, without.error?.message.includes("Ask-Us-Session")]).toEqual([400, true]);
  for (const session of ["", " ", "a b", "é", "a".repeat(101), "one, two"]) expect([session, (await call({ ...helper, "ask-us-session": session }, "GET", "/threads")).status]).toEqual([session, 400]);
  for (const session of ["a", "session_01AbC.d:e-f", "a".repeat(100)]) expect((await call({ ...helper, "ask-us-session": session }, "GET", "/threads")).status).toBe(200);
  for (const who of [mina, sam]) {
    expect((await call(who, "POST", "/threads/next")).status).toBe(403);
    expect((await call({ ...who, "ask-us-session": "one" }, "GET", "/threads")).status).toBe(400); // an agent's only
  }
});

test("ten sessions that ask at once get ten threads, and one that asks ten times at once gets one", async () => {
  const threads = await Promise.all(Array.from({ length: 12 }, (_, i) => ask(`Question ${String(i)}`)));
  const got = await Promise.all(Array.from({ length: 10 }, (_, i) => next({ ...helper, "ask-us-session": `s${String(i)}` })));
  expect(new Set(got).size).toBe(10);
  expect(got.every((id) => id !== undefined && threads.includes(id))).toBe(true);
  expect(new Set(await Promise.all(Array.from({ length: 10 }, () => next(one)))).size).toBe(1);
}, 30_000);
