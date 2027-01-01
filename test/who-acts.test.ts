import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, test } from "vitest";
import { z } from "zod";
import type { Match } from "../src/actor.ts";
import { addHuman, addKey, support } from "../src/callers.ts";
import { handler } from "../src/http.ts";
import { testDb } from "./db.ts";

const Kept = z.object({ entry: z.looseObject({ waitingOn: z.array(z.string()).optional() }) });
const Failed = z.object({ error: z.object({ code: z.string() }) });
const Started = z.object({ thread: z.object({ id: z.string() }) });
const Listed = z.object({ threads: z.array(z.object({ id: z.string() })) });

const toAll: Match[] = [{ type: "reporter" }, ...support];
let handle: (request: Request) => Promise<Response>;
let mina: Record<string, string>, helper: Record<string, string>, trusted: Record<string, string>, sam: Record<string, string>;

beforeAll(async () => {
  const sql = await testDb();
  handle = handler(sql);
  mina = { authorization: `Bearer ${await addKey(sql, { type: "app", name: "app" })}`, "ask-us-reporter": "id=u2&name=Mina" };
  helper = { authorization: `Bearer ${await addKey(sql, { type: "agent support", name: "helper" })}` };
  trusted = { authorization: `Bearer ${await addKey(sql, { type: "agent support", name: "trusted", shows: toAll })}` };
  await addHuman(sql, { name: "sam", password: "correct horse", shows: toAll, reaches: "all" });
  sam = { authorization: `Basic ${btoa("sam:correct horse")}` };
}, 60_000);

async function call(headers: Record<string, string>, path: string, body?: object): Promise<{ status: number; body: unknown }> {
  const response = await handle(new Request(`http://ask-us.test${path}`, { headers, ...(body ? { method: "POST", body: JSON.stringify(body) } : {}) }));
  return { status: response.status, body: await response.json() };
}

async function started() {
  const id = randomUUID();
  return { first: id, thread: Started.parse((await call(mina, "/threads", { id, text: "Thanks!" })).body).thread.id };
}
const write = (who: Record<string, string>, thread: string, entry: object) => call(who, `/threads/${thread}/log`, { id: randomUUID(), ...entry });
const waits = async (who: Record<string, string>, thread: string) => Listed.parse((await call(who, "/threads?waitingOn=me")).body).threads.some((t) => t.id === thread);
const last = async (thread: string) => z.object({ thread: z.object({ log: z.array(z.object({ id: z.string() })) }) }).parse((await call(sam, `/threads/${thread}`)).body).thread.log.at(-1)?.id;
const refused = (r: { status: number; body: unknown }) => [r.status, Failed.parse(r.body).error.code];

test("support that may answer says nothing is owed, and nobody has the thread to do", async () => {
  const { first, thread } = await started();
  const kept = await write(sam, thread, { after: first, to: [] });
  expect([kept.status, Kept.parse(kept.body).entry.waitingOn]).toEqual([201, []]);
  for (const who of [helper, sam]) expect(await waits(who, thread)).toBe(false);
});

test("the reporter writes again, and support is expected again", async () => {
  const { first, thread } = await started();
  await write(sam, thread, { after: first, to: [], text: "She has what she needs." });
  await write(mina, thread, { text: "One more thing." });
  expect(await waits(helper, thread)).toBe(true);
});

test("support that may not answer can't say it", async () => {
  const { first, thread } = await started();
  expect(refused(await write(helper, thread, { after: first, to: [] }))).toEqual([403, "not_allowed"]);
  expect(await waits(helper, thread)).toBe(true);
});

test("what someone hasn't read can't be let go of", async () => {
  const { first, thread } = await started();
  await write(mina, thread, { text: "Wait, it's empty again." });
  expect(refused(await write(sam, thread, { after: first, to: [] }))).toEqual([409, "newer_entry"]);
  expect(refused(await write(sam, thread, { to: [] }))).toEqual([400, "invalid"]);
});

test("an agent can't act for a human, and a human can for an agent", async () => {
  const { first, thread } = await started();
  const held = randomUUID();
  await write(trusted, thread, { id: held, after: first, text: "Fixed by Friday.", view: toAll });
  const nothing = randomUUID();
  await write(trusted, thread, { id: nothing, after: held, to: [] });
  expect([await waits(trusted, thread), await waits(sam, thread)]).toEqual([false, true]);
  await write(mina, thread, { text: "And my notes?" });
  await write(sam, thread, { after: await last(thread), to: [] });
  for (const who of [trusted, sam]) expect(await waits(who, thread)).toBe(false);
});

describe("tagging who should act", () => {
  const whoWaits = async (thread: string) => {
    const waiting = await Promise.all([helper, trusted, sam].map((who) => waits(who, thread)));
    return ["helper", "trusted", "sam"].filter((_, i) => waiting[i]);
  };
  const message = (r: { body: unknown }) => z.object({ error: z.object({ message: z.string() }) }).parse(r.body).error.message;
  const hasNews = async (thread: string) => Listed.parse((await call(mina, "/threads?news=true")).body).threads.some((t) => t.id === thread);

  test("a person answers and is done, and the reporter can still write to them, or to support", async () => {
    const { first, thread } = await started();
    await write(sam, thread, { after: first, text: "Fixed, try again.", view: toAll });
    expect([await whoWaits(thread), await hasNews(thread)]).toEqual([[], true]);
    expect((await write(mina, thread, { text: "Still empty.", to: ["sam"] })).status).toBe(201);
    expect([await whoWaits(thread), await hasNews(thread)]).toEqual([["sam"], false]);
    await write(mina, thread, { text: "Anyone?", to: ["support"] });
    expect(await whoWaits(thread)).toEqual(["helper", "trusted", "sam"]);
  });

  test("someone who hasn't answered the reporter can't be tagged by them, and isn't given away", async () => {
    const start = await call(mina, "/threads", { id: randomUUID(), text: "Can I talk to sam?", to: ["sam"] });
    expect(refused(start)).toEqual([400, "invalid"]);
    expect(message(start)).toBe('to: the names you can tag here are "support".');
    const { first, thread } = await started();
    const note = randomUUID(), held = randomUUID();
    await write(sam, thread, { id: note, text: "Is it our bug?" });
    await write(helper, thread, { id: held, after: note, text: "Our bug, sorry.", view: toAll });
    for (const name of ["sam", "helper"]) expect(message(await write(mina, thread, { text: "x", to: [name] }))).toBe(message(start));
    // What sam lets through is helper's answer.
    await write(sam, thread, { after: held, approve: held });
    expect(message(await write(mina, thread, { text: "x", to: ["sam"] }))).toContain('are "support", "helper".');
    await write(mina, thread, { text: "When?", to: ["helper"] });
    expect(await whoWaits(thread)).toEqual(["helper"]);
    expect(first).not.toBe(note);
  });

  test("a name in the text tags nobody", async () => {
    const { first, thread } = await started();
    await write(sam, thread, { after: first, text: "Fixed. @reporter @helper", view: toAll });
    expect(await whoWaits(thread)).toEqual([]);
    await write(mina, thread, { text: "@sam it isn't" });
    expect(await whoWaits(thread)).toEqual(["helper", "trusted", "sam"]);
  });

  test("the reporter needs nothing more, and support still owes what it owed", async () => {
    const { thread } = await started();
    await write(mina, thread, { text: "Never mind.", to: [] });
    expect(await whoWaits(thread)).toEqual(["helper", "trusted", "sam"]);
    await write(sam, thread, { after: await last(thread), text: "Under Settings.", view: toAll });
    await write(mina, thread, { text: "Thanks!", to: [] });
    expect([await whoWaits(thread), await hasNews(thread)]).toEqual([[], false]);
  });

  test("support asks the reporter something, or one of its own by name", async () => {
    const { first, thread } = await started();
    const asked = Kept.parse((await write(sam, thread, { after: first, text: "Which browser?", view: toAll, to: ["reporter", "trusted"] })).body).entry;
    expect(asked.waitingOn).toEqual(["reporter", "trusted"]);
    expect(await whoWaits(thread)).toEqual(["trusted"]);
    await write(trusted, thread, { text: "Look at this?", to: ["helper"] });
    expect(await whoWaits(thread)).toEqual(["helper"]);
  });

  test("only someone who can view it can be tagged, and a wrong name says which are right", async () => {
    const { first, thread } = await started();
    const people = [{ type: "human support" }];
    expect(refused(await write(sam, thread, { text: "x", to: ["reporter"] }))).toEqual([403, "not_allowed"]);
    expect(refused(await write(sam, thread, { text: "x", view: people, to: ["helper"] }))).toEqual([403, "not_allowed"]);
    expect(message(await write(sam, thread, { text: "x", to: ["Sam"] }))).toContain('"support", "reporter", "helper", "sam", "trusted"');
    expect(message(await write(mina, thread, { text: "x", to: "support" }))).toBe('to: send a list of names, such as ["support"]');
    expect(refused(await write(helper, thread, { after: first, to: [] }))).toEqual([403, "not_allowed"]);
  });

  test("an answer that is held is for a human, whoever it tags, and an empty list on it changes nothing", async () => {
    for (const to of [["reporter"], []]) {
      const { first, thread } = await started();
      const kept = Kept.parse((await write(helper, thread, { after: first, text: "By Friday.", view: toAll, to })).body).entry;
      expect(kept.waitingOn).toEqual(["human"]);
    }
  });

  test("what a human lets through tags who its writer tagged, and support sees who before", async () => {
    const { first, thread } = await started();
    const held = randomUUID();
    const draft = await write(helper, thread, { id: held, after: first, text: "By Friday. Which format?", view: toAll, to: ["reporter", "trusted", "support"] });
    expect(z.object({ entry: z.object({ to: z.array(z.string()) }) }).parse(draft.body).entry.to).toEqual(["reporter", "trusted", "support"]);
    expect(await whoWaits(thread)).toEqual(["sam"]);
    const out = Kept.parse((await write(sam, thread, { after: held, approve: held })).body).entry;
    expect(out.waitingOn).toEqual(["reporter", "trusted", "support"]);
    expect(JSON.stringify((await call(mina, `/threads/${thread}`)).body)).not.toContain("trusted");
  });

  test("a draft that was replaced tags nobody", async () => {
    const { first, thread } = await started();
    const held = randomUUID();
    await write(helper, thread, { id: held, after: first, text: "By Friday.", view: toAll, to: ["trusted"] });
    await write(sam, thread, { after: held, text: "No date yet.", view: toAll });
    expect(await whoWaits(thread)).toEqual([]);
  });

  test("a note that tags nobody changes nothing, and one that tags someone hands the thread on", async () => {
    const { thread } = await started();
    await write(helper, thread, { text: "Seen this before." });
    expect(await whoWaits(thread)).toEqual(["helper", "trusted", "sam"]);
    await write(helper, thread, { text: "Mina asks for a person.", to: ["sam"] });
    expect(await whoWaits(thread)).toEqual(["sam"]);
    await write(trusted, thread, { after: await last(thread), text: "A person will answer you.", view: toAll });
    expect(await whoWaits(thread)).toEqual(["sam"]);
    await write(sam, thread, { text: "Anyone?", to: ["support"] });
    expect(await whoWaits(thread)).toEqual(["helper", "trusted", "sam"]);
  });

  test("an agent that tags support calls the humans too", async () => {
    const { first, thread } = await started();
    await write(trusted, thread, { after: first, text: "Someone will answer you.", view: toAll, to: ["support"] });
    expect(await whoWaits(thread)).toContain("sam");
  });

  test("a new thread has to be for someone", async () => {
    expect(refused(await call(mina, "/threads", { id: randomUUID(), text: "x", to: [] }))).toEqual([400, "invalid"]);
  });
});

describe("a reply to a question", () => {
  const on = async (thread: string) => z.object({ thread: z.object({ waitingOn: z.array(z.string()) }) }).parse((await call(sam, `/threads/${thread}`)).body).thread.waitingOn;

  test("goes to whoever asked, unless it tags someone, and the next one to support", async () => {
    const { first, thread } = await started();
    await write(sam, thread, { after: first, text: "Which colours?", view: toAll, to: ["reporter"] });
    const reply = z.object({ entry: z.object({ to: z.array(z.string()) }) }).parse((await write(mina, thread, { text: "Red and green." })).body).entry;
    expect([reply.to, await on(thread)]).toEqual([["sam"], ["sam"]]);
    await write(sam, thread, { after: await last(thread), text: "Noted.", view: toAll });
    await write(mina, thread, { text: "One more thing." });
    expect(await on(thread)).toEqual(["support"]);
    await write(sam, thread, { after: await last(thread), text: "Which?", view: toAll, to: ["reporter"] });
    await write(mina, thread, { text: "Anyone else there?", to: ["support"] });
    expect(await on(thread)).toEqual(["support"]);
  });

  test("goes to the agent whose question a human approved", async () => {
    const { first, thread } = await started();
    const asked = randomUUID();
    await write(helper, thread, { id: asked, after: first, text: "Which browser?", view: toAll, to: ["reporter"] });
    await write(sam, thread, { after: asked, approve: asked });
    await write(mina, thread, { text: "Firefox." });
    expect(await on(thread)).toEqual(["helper"]);
  });
});

test("support lists what waits on the reporter, or on someone by name", async () => {
  const { first, thread } = await started();
  const list = async (on: string) => Listed.parse((await call(sam, `/threads?waitingOn=${on}`)).body).threads.some((t) => t.id === thread);
  const all = async () => [await list("reporter"), await list("trusted"), await list("helper"), await list("sam")];
  expect(await all()).toEqual([false, false, false, false]);
  await write(sam, thread, { after: first, text: "Which one?", view: toAll, to: ["reporter", "trusted"] });
  expect(await all()).toEqual([true, true, false, false]);
  const wrong = await call(sam, "/threads?waitingOn=nobody");
  expect([refused(wrong), JSON.stringify(wrong.body)]).toEqual([[400, "invalid"], expect.stringContaining("helper, sam, trusted")]);
  expect(refused(await call(mina, "/threads?waitingOn=reporter"))).toEqual([400, "invalid"]);
});

describe("what the reporter is told", () => {
  const Told = z.object({ entry: z.object({ id: z.string(), to: z.array(z.string()) }), since: z.array(z.object({ text: z.string().optional() })) });
  const Read = z.object({ thread: z.object({ log: z.array(z.object({ text: z.string().optional(), to: z.array(z.string()).optional() })) }) });

  test("who has each of their messages, and never who support tagged", async () => {
    const { first, thread } = await started();
    await write(sam, thread, { after: first, text: "Which browser?", view: toAll, to: ["reporter", "helper"] });
    expect(Told.parse((await write(mina, thread, { text: "Firefox.", to: ["sam", "support"] })).body).entry.to).toEqual(["sam", "support"]);
    await write(mina, thread, { text: "Thanks!", to: [] });
    const { log } = Read.parse((await call(mina, `/threads/${thread}`)).body).thread;
    expect(log.map((e) => e.to)).toEqual([["support"], undefined, ["sam", "support"], []]);
  });

  test("what was written since their message before, also when they send it again", async () => {
    const { first, thread } = await started();
    await write(helper, thread, { text: "PRIVATE" });
    await write(sam, thread, { after: await last(thread), text: "Fixed.", view: toAll });
    const more = { id: randomUUID(), text: "It started on Monday." };
    const told = await write(mina, thread, more);
    expect(Told.parse(told.body).since).toEqual([{ text: "Fixed." }]);
    expect(JSON.stringify(told.body)).not.toContain("PRIVATE");
    await write(sam, thread, { after: await last(thread), text: "Later.", view: toAll });
    expect(await write(mina, thread, more)).toEqual(told);
    expect(Told.parse((await write(mina, thread, { text: "And now?" })).body).since).toEqual([{ text: "Later." }]);
    expect(Told.parse((await write(mina, thread, { text: "Hello?" })).body).since).toEqual([]);
    expect(first).not.toBe(more.id);
  });
});

test("a list says how many messages its reader can view", async () => {
  const { thread } = await started();
  await write(sam, thread, { text: "Private." });
  const count = async (who: Record<string, string>) => z.object({ threads: z.array(z.object({ id: z.string(), messages: z.number() })) }).parse((await call(who, "/threads?sortBy=latestLastLog")).body).threads.find((t) => t.id === thread)?.messages;
  expect([await count(sam), await count(mina)]).toEqual([2, 1]);
});

test("a list shows what was said last, and not that nothing more is needed", async () => {
  const { first, thread } = await started();
  await write(sam, thread, { after: first, to: [] });
  const listed = z.object({ threads: z.array(z.object({ id: z.string(), last: z.object({ id: z.string() }) })) }).parse((await call(sam, "/threads")).body).threads;
  expect(listed.find((t) => t.id === thread)?.last.id).toBe(first);
});

test("support can ask who is on support, and a reporter can't", async () => {
  expect((await call(helper, "/support")).body).toEqual({ support: [
    { name: "helper", type: "agent support", mayAnswer: false, reaches: "all" },
    { name: "sam", type: "human support", mayAnswer: true, reaches: "all" },
    { name: "trusted", type: "agent support", mayAnswer: true, reaches: "all" },
  ] });
  expect(refused(await call(mina, "/support"))).toEqual([403, "not_allowed"]);
});
