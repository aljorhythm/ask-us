import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, test } from "vitest";
import { z } from "zod";
import type { Match } from "../src/actor.ts";
import { handler } from "../src/http.ts";
import { addHuman, addKey } from "../src/callers.ts";
import { realPostgres, testDb } from "./db.ts";
import type { Sql } from "../src/sql.ts";

const EntryOut = z.object({ id: z.string(), at: z.iso.datetime(), actor: z.looseObject({ type: z.string(), name: z.string().optional() }), text: z.string().optional() }).loose();
const ThreadOut = z.object({ id: z.string(), waitingOn: z.array(z.string()).optional(), log: z.array(EntryOut) });
const OneThread = z.object({ thread: ThreadOut });
const Threads = z.object({ threads: z.array(z.object({ id: z.string(), waitingOn: z.array(z.string()).optional(), first: EntryOut, last: EntryOut })) });
const OneEntry = z.object({ entry: EntryOut });
const Failure = z.object({ error: z.object({ code: z.string(), message: z.string() }) });

const toAll: Match[] = [{ type: "reporter" }, { type: "agent support" }, { type: "human support" }];

let sql: Sql;
let handle: (request: Request) => Promise<Response>;
let app: string, helper: string, sam: string;

beforeAll(async () => {
  sql = await testDb();
  handle = handler(sql);
  app = `Bearer ${await addKey(sql, { type: "app", name: "app" })}`;
  helper = `Bearer ${await addKey(sql, { type: "agent support", name: "helper" })}`;
  await addHuman(sql, { name: "sam", shows: toAll, password: "correct horse", reaches: "all" });
  sam = `Basic ${btoa("sam:correct horse")}`;
}, 60_000);

type Caller = { authorization?: string; reporter?: string };
const as = (id: string, name = "Mina"): Caller => ({ authorization: app, reporter: new URLSearchParams({ id, name }).toString() });

async function call(caller: Caller, method: string, path: string, body?: unknown): Promise<{ status: number; body: unknown }> {
  const headers = new Headers();
  if (caller.authorization) headers.set("authorization", caller.authorization);
  if (caller.reporter) headers.set("ask-us-reporter", caller.reporter);
  const response = await handle(new Request(`http://ask-us.test${path}`, { method, headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }));
  const text = await response.text();
  return { status: response.status, body: text ? JSON.parse(text) : undefined };
}

/** A new reporter with one thread, so no test sees another's. */
async function started(text = "My chart is empty.") {
  const reporter = randomUUID();
  const id = randomUUID();
  const made = await call(as(reporter), "POST", "/threads", { id, text });
  expect(made.status).toBe(201);
  return { reporter, first: id, thread: OneThread.parse(made.body).thread.id };
}

const news = async (caller: Caller) => Threads.parse((await call(caller, "GET", "/threads?news=true")).body).threads.map((t) => t.id);
const waiting = async (caller: Caller) => Threads.parse((await call(caller, "GET", "/threads?waitingOn=me")).body).threads.map((t) => t.id);
const read = async (caller: Caller, id: string) => OneThread.parse((await call(caller, "GET", `/threads/${id}`)).body).thread;
const write = (caller: Caller, id: string, entry: object) => call(caller, "POST", `/threads/${id}/log`, { id: randomUUID(), ...entry });
const code = (r: { body: unknown }) => Failure.parse(r.body).error.code;

test("someone asks, support finds it and answers, and they hear back", async () => {
  const { reporter, first, thread } = await started("My chart is empty, but I logged all week.");

  expect(await waiting({ authorization: helper })).toContain(thread);
  expect(await news(as(reporter))).toEqual([]);

  expect((await write({ authorization: helper }, thread, { text: "A skipped day makes the chart draw nothing.", to: ["sam"] })).status).toBe(201);
  expect(await waiting({ authorization: helper })).not.toContain(thread);
  expect(await waiting({ authorization: sam })).toContain(thread);

  const seen = (await read({ authorization: sam }, thread)).log;
  expect(seen.map((e) => e.actor.name)).toEqual(["Mina", "helper"]);
  expect((await write({ authorization: sam }, thread, { after: seen[1]?.id, view: toAll, text: "Our bug, sorry. We're fixing it." })).status).toBe(201);

  expect(await news(as(reporter))).toEqual([thread]);
  const heard = await read(as(reporter), thread);
  expect(heard.log.map((e) => [e.actor.name, e.actor.type, e.text])).toEqual([
    ["Mina", "reporter", "My chart is empty, but I logged all week."],
    ["sam", "human support", "Our bug, sorry. We're fixing it."],
  ]);
  expect(heard.log[0]?.id).toBe(first);

  expect((await write(as(reporter), thread, { text: "Thanks! It's still empty on my phone." })).status).toBe(201);
  expect(await news(as(reporter))).toEqual([]);
  expect(await waiting({ authorization: helper })).toContain(thread);
});

describe("what a reporter can reach", () => {
  test("another reporter's thread isn't found, to read or to write", async () => {
    const { thread } = await started();
    const other = as(randomUUID(), "Ravi");
    expect(await call(other, "GET", `/threads/${thread}`)).toMatchObject({ status: 404, body: { error: { code: "not_found" } } });
    expect((await write(other, thread, { text: "hello" })).status).toBe(404);
    expect(Threads.parse((await call(other, "GET", "/threads")).body).threads).toEqual([]);
  });

  test("nothing they are sent hints at what they can't view", async () => {
    const { reporter, thread } = await started();
    await write({ authorization: helper }, thread, { text: "SECRET remark", data: { label: "broken" } });
    const answers = [
      await call(as(reporter), "GET", `/threads/${thread}`),
      await call(as(reporter), "GET", "/threads"),
      await write(as(reporter), thread, { text: "Any news?" }),
    ];
    for (const answer of answers) {
      const sent = JSON.stringify(answer.body);
      for (const hidden of ["SECRET", "broken", "helper", "approv", "waitingOn", "view", " support"]) expect(sent).not.toContain(hidden);
    }
  });

  test("they can't hide what they said from support", async () => {
    const { reporter, thread } = await started();
    const id = randomUUID();
    const only = await call(as(reporter), "POST", `/threads/${thread}/log`, { id, text: "Only me?", view: [{ type: "reporter" }] });
    expect([only.status, code(only)]).toEqual([400, "invalid"]);
    await call(as(reporter), "POST", `/threads/${thread}/log`, { id, text: "Only me?" });
    expect((await read({ authorization: helper }, thread)).log.map((e) => e.id)).toContain(id);
  });

  test("forgetting a reporter deletes their threads, and nobody else's", async () => {
    const mine = await started();
    const theirs = await started();
    expect((await call(as(mine.reporter), "DELETE", "/reporter")).status).toBe(204);
    expect((await call({ authorization: helper }, "GET", `/threads/${mine.thread}`)).status).toBe(404);
    expect((await call({ authorization: helper }, "GET", `/threads/${theirs.thread}`)).status).toBe(200);
  });
});

describe("what support writes", () => {
  test("it's for support only, unless it says otherwise", async () => {
    const { reporter, thread } = await started();
    await write({ authorization: sam }, thread, { text: "Looks like the export." });
    expect((await read(as(reporter), thread)).log).toHaveLength(1);
  });

  test("an agent's answer is held, and a human is expected", async () => {
    const { reporter, first, thread } = await started();
    const held = await write({ authorization: helper }, thread, { after: first, view: toAll, text: "Fixed by Friday." });
    expect(held.status).toBe(201);
    expect(OneEntry.parse(held.body).entry).toMatchObject({ approval: { neededFrom: "human" }, view: [{ type: "agent support" }, { type: "human support" }], waitingOn: ["human"] });
    expect((await read(as(reporter), thread)).log).toHaveLength(1);
    expect(await news(as(reporter))).toEqual([]);
    expect(await waiting({ authorization: sam })).toContain(thread);
  });

  test("a human who may not answer is held too", async () => {
    await addHuman(sql, { name: "new", password: "battery staple", reaches: "all" });
    const { reporter, first, thread } = await started();
    const held = await write({ authorization: `Basic ${btoa("new:battery staple")}` }, thread, { after: first, view: toAll, text: "Hi!" });
    expect(OneEntry.parse(held.body).entry).toMatchObject({ approval: { neededFrom: "human" } });
    expect((await read(as(reporter), thread)).log).toHaveLength(1);
  });

  test("an answer is refused when something was added after what its writer saw", async () => {
    const { reporter, first, thread } = await started();
    await write(as(reporter), thread, { text: "Never mind, I found it." });
    const late = await write({ authorization: sam }, thread, { after: first, view: toAll, text: "Try this." });
    expect(late.status).toBe(409);
    expect(code(late)).toBe("newer_entry");
  });

  test("an answer has to say what it comes after", async () => {
    const { thread } = await started();
    const answer = await write({ authorization: sam }, thread, { view: toAll, text: "Hi" });
    expect([answer.status, code(answer)]).toEqual([400, "invalid"]);
  });

  test("nobody can show an entry to more of support than they may", async () => {
    const quiet = `Bearer ${await addKey(sql, { type: "agent support", name: "quiet", shows: [{ type: "human support" }] })}`;
    const { thread } = await started();
    const wide = await write({ authorization: quiet }, thread, { text: "hi", view: [{ type: "agent support" }] });
    expect([wide.status, code(wide)]).toEqual([403, "not_allowed"]);
    await write({ authorization: quiet }, thread, { text: "for people only" });
    expect((await read({ authorization: helper }, thread)).log).toHaveLength(1);
    expect((await read({ authorization: sam }, thread)).log).toHaveLength(2);
  });

  test("support can't start a thread, or forget a reporter", async () => {
    expect((await call({ authorization: sam }, "POST", "/threads", { id: randomUUID(), text: "Hi" })).status).toBe(403);
    expect((await call({ authorization: sam }, "DELETE", "/reporter")).status).toBe(403);
  });
});

describe("an entry only some of support can view", () => {
  test("is left out for the rest", async () => {
    const { thread } = await started();
    await write({ authorization: sam }, thread, { view: [{ type: "human support" }], text: "Between us." });
    expect((await read({ authorization: sam }, thread)).log).toHaveLength(2);
    expect((await read({ authorization: helper }, thread)).log).toHaveLength(1);
  });
});

describe("finding work", () => {
  test("the longest wait comes first, up to the limit", async () => {
    const a = await started("first");
    const b = await started("second");
    const list = async (query: string) => Threads.parse((await call({ authorization: helper }, "GET", `/threads?${query}`)).body).threads.map((t) => t.id);
    const order = (await list("waitingOn=me&sortBy=earliestLastLog")).filter((id) => id === a.thread || id === b.thread);
    expect(order).toEqual([a.thread, b.thread]);
    expect(await list("sortBy=latestLastLog&limit=1")).toEqual([b.thread]);
    expect(await list(`reporter=${a.reporter}`)).toEqual([a.thread]);
  });

  test("each thread comes with its first and last entry", async () => {
    const { thread, reporter } = await started("first words");
    await write(as(reporter), thread, { text: "last words" });
    const found = Threads.parse((await call({ authorization: helper }, "GET", `/threads?reporter=${reporter}`)).body).threads[0];
    expect([found?.first.text, found?.last.text]).toEqual(["first words", "last words"]);
  });

  test("a parameter it doesn't know, or a limit over 100, is refused", async () => {
    for (const query of ["limit=101", "sortBy=newest", "waitingOn=nobody", "expectedActor=me", "colour=red"]) {
      expect((await call({ authorization: helper }, "GET", `/threads?${query}`)).status).toBe(400);
    }
  });
});

describe("sending it again", () => {
  test("the same entry is kept once, and gets the first answer again", async () => {
    const reporter = as(randomUUID());
    const entry = { id: randomUUID(), text: "Export this." };
    const once = await call(reporter, "POST", "/threads", entry);
    const again = await call(reporter, "POST", "/threads", entry);
    expect(again.body).toEqual(once.body);
    expect(Threads.parse((await call(reporter, "GET", "/threads")).body).threads).toHaveLength(1);

    const more = { id: randomUUID(), text: "Please." };
    const path = `/threads/${OneThread.parse(once.body).thread.id}/log`;
    expect((await call(reporter, "POST", path, more)).body).toEqual((await call(reporter, "POST", path, more)).body);
    expect((await read(reporter, OneThread.parse(once.body).thread.id)).log).toHaveLength(2);
  });

  test("the same id with other words, or from someone else, is refused", async () => {
    const reporter = as(randomUUID());
    const id = randomUUID();
    await call(reporter, "POST", "/threads", { id, text: "one" });
    expect(code(await call(reporter, "POST", "/threads", { id, text: "two" }))).toBe("id_reused");
    expect(code(await call(as(randomUUID()), "POST", "/threads", { id, text: "one" }))).toBe("id_reused");
  });
});

describe("who is calling", () => {
  test("unknown credentials are refused, all in the same way", async () => {
    const wrong = ["", "Bearer nope", `Basic ${btoa("sam:wrong")}`, `Basic ${btoa("nobody:wrong")}`, `Basic ${btoa("helper:")}`, "Basic %%%"];
    for (const authorization of wrong) {
      expect(await call({ authorization }, "GET", "/threads")).toMatchObject({ status: 401, body: { error: { code: "unknown_caller" } } });
    }
  });

  test("the app has to say who for, and support can't", async () => {
    expect((await call({ authorization: app }, "GET", "/threads")).status).toBe(400);
    expect((await call({ authorization: helper, reporter: "id=u1" }, "GET", "/threads")).status).toBe(400);
  });

  test("a name in any script arrives as it is", async () => {
    const id = randomUUID();
    const made = await call(as(id, "美娜 & co"), "POST", "/threads", { id: randomUUID(), text: "hi" });
    expect(OneThread.parse(made.body).thread.log[0]?.actor.name).toBe("美娜 & co");
  });

  test("keys and passwords aren't in the database", async () => {
    const rows = JSON.stringify(await sql.query("SELECT * FROM ask_us.callers"));
    for (const secret of ["correct horse", app.slice(7), helper.slice(7)]) expect(rows).not.toContain(secret);
  });
});

describe("what can't be kept", () => {
  test("too long, empty, or not understood", async () => {
    const send = async (body: unknown) => (await call(as("u"), "POST", "/threads", body)).status;
    expect(await send({ id: randomUUID(), text: "x".repeat(4001) })).toBe(413);
    expect(await send({ id: randomUUID(), data: { x: "y".repeat(5000) } })).toBe(413);
    expect(await send({ id: randomUUID() })).toBe(400);
    expect(await send({ id: "not-a-uuid", text: "hi" })).toBe(400);
    expect(await send({ id: randomUUID(), text: "hi", colour: "red" })).toBe(400);
    expect(await send([])).toBe(400);
    expect(await send({ id: randomUUID(), text: "a\u0000b" })).toBe(400);
    expect(await send({ id: randomUUID(), data: { x: ["\u0000"] } })).toBe(400);
    expect(await send({ id: randomUUID(), text: "half \ud800", data: { x: "\ud800" } })).toBe(400);
    expect(await send({ id: randomUUID(), text: "it says \\u0000 on the page", data: { x: "\\ud800" } })).toBe(201);
    expect((await call(as("a\u0000b"), "GET", "/threads")).status).toBe(400);
  });

  test("a path that isn't there", async () => {
    expect((await call({ authorization: helper }, "GET", "/nope")).status).toBe(404);
    expect((await call({ authorization: helper }, "GET", "/threads/not-a-uuid")).status).toBe(404);
  });
});

test("the database refuses to change an entry, or to remove one by itself", async () => {
  await started();
  await expect(sql.query("UPDATE ask_us.entries SET text = 'changed'")).rejects.toThrow(/never change/);
  await expect(sql.query("DELETE FROM ask_us.entries")).rejects.toThrow(/never change/);
});

test.runIf(realPostgres)("of two answers written at once, one is kept and the other is told", async () => {
  const { first, thread } = await started();
  const both = await Promise.all(["one", "two"].map((text) => write({ authorization: sam }, thread, { after: first, view: toAll, text })));
  expect(both.map((r) => r.status).sort()).toEqual([201, 409]);
});
