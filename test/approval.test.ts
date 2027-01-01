import { randomUUID } from "node:crypto";
import { beforeAll, beforeEach, describe, expect, test } from "vitest";
import { z } from "zod";
import type { Match } from "../src/actor.ts";
import { addHuman, addKey, support } from "../src/callers.ts";
import { verdict, type Check } from "../src/check.ts";
import { handler } from "../src/http.ts";
import type { Sql } from "../src/sql.ts";
import { testDb } from "./db.ts";

const EntryOut = z.looseObject({ id: z.string(), at: z.string(), text: z.string().optional(), actor: z.looseObject({ name: z.string().optional(), type: z.string() }), approval: z.object({ neededFrom: z.string(), why: z.string().optional(), by: z.string().optional(), at: z.string().optional() }).optional(), release: z.string().optional() });
const Kept = z.object({ entry: EntryOut });
const Failed = z.object({ error: z.object({ code: z.string() }) });
const One = z.object({ thread: z.object({ id: z.string(), log: z.array(EntryOut) }) });
const Listed = z.object({ threads: z.array(z.object({ id: z.string(), first: EntryOut, last: EntryOut })) });
type Headers_ = Record<string, string>;

const toAll: Match[] = [{ type: "reporter" }, ...support];
const passes: Check = () => Promise.resolve({ passed: true });
let sql: Sql;
let check: Check;
let handle: (request: Request) => Promise<Response>;
let app: string, mina: Headers_, helper: Headers_, untrusted: Headers_, sam: Headers_, kim: Headers_;

beforeAll(async () => {
  sql = await testDb();
  handle = handler(sql, { check: (entry, thread) => check(entry, thread) });
  app = `Bearer ${await addKey(sql, { type: "app", name: "app" })}`;
  helper = { authorization: `Bearer ${await addKey(sql, { type: "agent support", name: "helper", shows: toAll })}` };
  untrusted = { authorization: `Bearer ${await addKey(sql, { type: "agent support", name: "untrusted" })}` };
  await addHuman(sql, { name: "sam", password: "correct horse", shows: toAll, reaches: "all" });
  await addHuman(sql, { name: "kim", password: "correct horse", reaches: "all" });
  sam = { authorization: `Basic ${btoa("sam:correct horse")}` };
  kim = { authorization: `Basic ${btoa("kim:correct horse")}` };
}, 60_000);

beforeEach(() => {
  check = (entry) => Promise.resolve(entry.text?.includes("Friday") ? { passed: false, why: "promises a date" } : { passed: true });
  mina = { authorization: app, "ask-us-reporter": `id=${randomUUID()}&name=Mina` };
});

async function call(headers: Headers_, path: string, body?: object, by = handle): Promise<{ status: number; body: unknown }> {
  const response = await by(new Request(`http://ask-us.test${path}`, { headers, ...(body ? { method: "POST", body: JSON.stringify(body) } : {}) }));
  return { status: response.status, body: await response.json() };
}
async function started() {
  const id = randomUUID();
  return { first: id, thread: One.parse((await call(mina, "/threads", { id, text: "My chart is empty." })).body).thread.id };
}
const write = (who: Headers_, thread: string, entry: object) => call(who, `/threads/${thread}/log`, { id: randomUUID(), ...entry });
const answer = async (who: Headers_, thread: string, after: string, text: string) => Kept.parse((await write(who, thread, { after, text, view: toAll })).body).entry;
const log = async (who: Headers_, thread: string) => One.parse((await call(who, `/threads/${thread}`)).body).thread.log;
const news = async (who: Headers_) => Listed.parse((await call(who, `/threads?${who === mina ? "news=true" : "waitingOn=me"}`)).body).threads;
const refused = (r: { status: number; body: unknown }) => [r.status, Failed.parse(r.body).error.code];

/** A thread where helper's answer is held. */
async function heldThread() {
  const { first, thread } = await started();
  const held = await answer(helper, thread, first, "Fixed by Friday.");
  return { first, thread, held };
}

describe("the check", () => {
  test("an agent's answer that passes goes to the reporter", async () => {
    const { first, thread } = await started();
    expect((await answer(helper, thread, first, "Click Export.")).approval).toBeUndefined();
    expect((await news(mina))[0]?.last.text).toBe("Click Export.");
  });

  test("one that doesn't is held, saying why, and only support knows", async () => {
    const { thread, held } = await heldThread();
    expect(held.approval).toEqual({ neededFrom: "human", why: "promises a date" });
    expect(await news(mina)).toEqual([]);
    expect(await log(mina, thread)).toHaveLength(1);
    expect((await news(sam)).map((t) => t.id)).toContain(thread);
  });

  test("it's given the answer and the whole thread, with what only support can view", async () => {
    const { thread } = await started();
    const remark = Kept.parse((await write(sam, thread, { text: "Known bug." })).body).entry;
    let given: unknown;
    check = (entry, whole) => {
      given = [entry.actor.name, entry.text, whole.reporter.name, whole.log.map((e) => e.text)];
      return passes(entry, whole);
    };
    await answer(helper, thread, remark.id, "Our bug.");
    expect(given).toEqual(["helper", "Our bug.", "Mina", ["My chart is empty.", "Known bug."]]);
  });

  test("only an answer from an agent that may answer is checked", async () => {
    let asked = 0;
    check = () => {
      asked += 1;
      return Promise.resolve({ passed: true });
    };
    const { first, thread } = await started();
    await write(helper, thread, { text: "a remark" });
    const last = (await log(helper, thread)).at(-1)?.id ?? first;
    expect((await answer(untrusted, thread, last, "Click Export.")).approval).toBeDefined();
    const held = (await log(sam, thread)).at(-1)?.id ?? first;
    expect((await answer(sam, thread, held, "Click Export.")).approval).toBeUndefined();
    expect(asked).toBe(0);
  });

  test("with no check, an agent's answer is held", async () => {
    const { first, thread } = await started();
    const kept = await call(helper, `/threads/${thread}/log`, { id: randomUUID(), after: first, text: "Click Export.", view: toAll }, handler(sql));
    expect(Kept.parse(kept.body).entry.approval).toBeDefined();
  });

  test("the reporter can write while it runs, and the answer is refused as out of date", async () => {
    const { first, thread } = await started();
    check = async () => {
      expect((await write(mina, thread, { text: "Wait, it's back." })).status).toBe(201);
      return { passed: true };
    };
    expect(refused(await write(helper, thread, { after: first, text: "Click Export.", view: toAll }))).toEqual([409, "newer_entry"]);
    expect(await log(sam, thread)).toHaveLength(2);
  });

  test("a retry gets the first answer again, without another check", async () => {
    const { first, thread } = await started();
    const same = { id: randomUUID(), after: first, text: "Click Export.", view: toAll };
    const once = await call(helper, `/threads/${thread}/log`, same);
    check = () => Promise.reject(new Error("asked again"));
    expect(await call(helper, `/threads/${thread}/log`, same)).toEqual(once);
  });
});

describe("a check that doesn't answer holds", () => {
  const entry = { id: "e1", actor: { identity: { provider: "ask-us", id: "a" }, type: "agent support" as const } };
  const thread = { id: "t1", reporter: { identity: { provider: "app", id: "u2" }, type: "reporter" as const }, log: [] };
  test.each<[string, Check]>([
    ["it fails", () => Promise.reject(new Error("no"))],
    ["it throws", () => { throw new Error("no"); }],
    ["it never answers", () => new Promise(() => undefined)],
    ["it answers something else", z.custom<Check>().parse(() => Promise.resolve("yes"))],
  ])("%s", async (_, broken) => {
    expect(await verdict(broken, entry, thread, 20)).toMatchObject({ passed: false });
  });
});

describe("while one is waiting", () => {
  test("an agent can't reword it until it passes, and a word from a human ends that", async () => {
    const { thread, held } = await heldThread();
    const again = await answer(helper, thread, held.id, "Fixed soon.");
    expect(again.approval).toEqual({ neededFrom: "human", why: "an earlier answer waits for approval" });

    const back = Kept.parse((await write(sam, thread, { text: "No dates, please." })).body).entry;
    expect((await answer(helper, thread, back.id, "Fixed soon.")).approval).toBeUndefined();
  });

  test("the reporter writing doesn't end it", async () => {
    const { thread } = await heldThread();
    const more = Kept.parse((await write(mina, thread, { text: "Any news?" })).body).entry;
    expect((await answer(helper, thread, more.id, "Fixed soon.")).approval).toBeDefined();
  });
});

describe("approving", () => {
  test("the reporter gets it as its writer wrote it, after what they said meanwhile, at the time it was approved", async () => {
    const { thread, held } = await heldThread();
    const more = Kept.parse((await write(mina, thread, { text: "Any news?" })).body).entry;
    const release = Kept.parse((await write(sam, thread, { after: more.id, approve: held.id })).body).entry;
    expect(release.approves).toMatchObject({ id: held.id });

    const seen = await log(mina, thread);
    expect(seen.map((e) => [e.actor.name, e.text])).toEqual([["Mina", "My chart is empty."], ["Mina", "Any news?"], ["helper", "Fixed by Friday."]]);
    expect(seen.at(-1)).toEqual({ id: held.id, at: release.at, actor: held.actor, text: "Fixed by Friday." });
    expect((await news(mina)).map((t) => t.last)).toEqual([seen.at(-1)]);

    expect((await log(helper, thread)).map((e) => e.text)).toEqual(["My chart is empty.", "Fixed by Friday.", "Any news?", undefined]);
  });

  test("a thread with a release in it is deleted with the rest", async () => {
    const { thread, held } = await heldThread();
    await write(sam, thread, { after: held.id, approve: held.id });
    expect((await handle(new Request("http://ask-us.test/reporter", { method: "DELETE", headers: mina }))).status).toBe(204);
    expect((await call(sam, `/threads/${thread}`)).status).toBe(404);
  });

  test("another reporter still can't reach it", async () => {
    const { thread, held } = await heldThread();
    await write(sam, thread, { after: held.id, approve: held.id });
    expect(refused(await call({ ...mina, "ask-us-reporter": "id=someone-else" }, `/threads/${thread}`))).toEqual([404, "not_found"]);
  });

  test("only a human who may answer can", async () => {
    const { thread, held } = await heldThread();
    for (const who of [helper, untrusted, kim]) expect(refused(await write(who, thread, { after: held.id, approve: held.id }))).toEqual([403, "not_allowed"]);
    expect(refused(await write(mina, thread, { after: held.id, approve: held.id }))).toEqual([400, "invalid"]);
    expect(await news(mina)).toEqual([]);
  });

  test("not over something the human hasn't read", async () => {
    const { thread, held } = await heldThread();
    await write(mina, thread, { text: "Any news?" });
    expect(refused(await write(sam, thread, { after: held.id, approve: held.id }))).toEqual([409, "newer_entry"]);
  });

  test("only what is held in this thread, and once", async () => {
    const other = await heldThread();
    const { first, thread, held } = await heldThread();
    for (const release of [first, other.held.id, randomUUID()]) expect(refused(await write(sam, thread, { after: held.id, approve: release }))).toEqual([400, "invalid"]);
    const done = Kept.parse((await write(sam, thread, { after: held.id, approve: held.id })).body).entry;
    expect(refused(await write(sam, thread, { after: done.id, approve: held.id }))).toEqual([400, "invalid"]);
  });

  test("it says nothing else", async () => {
    const { thread, held } = await heldThread();
    for (const more of [{ text: "Hi" }, { refs: [] }, { data: {} }, { view: toAll }, { to: [] }]) expect(refused(await write(sam, thread, { after: held.id, approve: held.id, ...more }))).toEqual([400, "invalid"]);
  });
});

describe("answers that need approval are shown to support, in a list and in the thread", () => {
  const Held = z.object({ id: z.string(), needsApproval: z.array(EntryOut).optional() });
  const inList = async (who: Headers_, thread: string) => z.object({ threads: z.array(Held) }).parse((await call(who, "/threads?sortBy=latestLastLog")).body).threads.find((t) => t.id === thread)?.needsApproval;
  const inThread = async (who: Headers_, thread: string) => z.object({ thread: Held }).parse((await call(who, `/threads/${thread}`)).body).thread.needsApproval;
  const both = async (who: Headers_, thread: string) => [await inList(who, thread), await inThread(who, thread)];

  test("each one, whatever an agent adds after it, until it's released", async () => {
    const { thread, held } = await heldThread();
    const second = await answer(helper, thread, held.id, "Or later.");
    const note = Kept.parse((await write(helper, thread, { text: "Sam: is it Friday?" })).body).entry;
    expect(await both(sam, thread)).toEqual([[held, second], [held, second]]);
    expect(await both(mina, thread)).toEqual([undefined, undefined]);
    await write(sam, thread, { after: note.id, approve: held.id });
    expect(await both(sam, thread)).toEqual([[], []]);
  });

  test("none once a human wrote, or when nothing was held", async () => {
    const { thread } = await heldThread();
    await write(sam, thread, { text: "Leave out the day." });
    expect(await both(helper, thread)).toEqual([[], []]);
    const { first, thread: other } = await started();
    await answer(helper, other, first, "Click Export.");
    expect(await both(sam, other)).toEqual([[], []]);
  });

  test("only to those who can view it", async () => {
    const { first, thread } = await started();
    const held = Kept.parse((await write(helper, thread, { after: first, text: "By Friday.", view: [{ type: "reporter" }, { type: "human support" }] })).body).entry;
    expect(await both(sam, thread)).toEqual([[held], [held]]);
    expect(await both(untrusted, thread)).toEqual([[], []]);
  });
});

describe("a draft and what became of it", () => {
  const toMina = async () => (await log(mina, (await news(mina))[0]?.id ?? "")).map((e) => e.text);

  test("one that was replaced can't go out any more", async () => {
    const { thread, held } = await heldThread();
    const own = await answer(sam, thread, held.id, "No date yet.");
    const late = await write(sam, thread, { after: own.id, approve: held.id });
    expect(refused(late)).toEqual([400, "invalid"]);
    expect(JSON.stringify(late.body)).toContain("answered since");
    expect(await toMina()).toEqual(["My chart is empty.", "No date yet."]);
  });

  test("of two, releasing one leaves the other in", async () => {
    const { thread, held } = await heldThread();
    const second = await answer(helper, thread, held.id, "By Friday, or later.");
    const done = Kept.parse((await write(sam, thread, { after: second.id, approve: second.id })).body).entry;
    expect(refused(await write(sam, thread, { after: done.id, approve: held.id }))).toEqual([400, "invalid"]);
    expect(await toMina()).toEqual(["My chart is empty.", "By Friday, or later."]);
  });

  test("a word between support doesn't stop a release", async () => {
    const { thread } = await heldThread();
    const held = (await log(sam, thread)).at(-1)?.id;
    const word = Kept.parse((await write(kim, thread, { text: "Sam, can this go?" })).body).entry;
    expect((await write(sam, thread, { after: word.id, approve: held })).status).toBe(201);
  });

  test("support sees that it went out, and what did, everywhere", async () => {
    const { thread, held } = await heldThread();
    const id = randomUUID();
    const once = await call(sam, `/threads/${thread}/log`, { id, after: held.id, approve: held.id });
    const done = Kept.parse(once.body).entry;
    expect(done).toMatchObject({ approves: { id: held.id, actor: held.actor, text: "Fixed by Friday." } });
    expect(await call(sam, `/threads/${thread}/log`, { id, after: held.id, approve: held.id })).toEqual(once);
    expect((await log(helper, thread)).slice(-2)).toEqual([{ ...held, approval: { ...held.approval, by: "sam", at: done.at } }, done]);
    const listed = Listed.parse((await call(sam, "/threads?sortBy=latestLastLog")).body).threads.find((t) => t.id === thread);
    expect(listed?.last).toEqual(done);
    expect(JSON.stringify(await log(mina, thread))).not.toMatch(/approv/);
  });

  test("support that couldn't view the draft isn't told what it said", async () => {
    const { first, thread } = await started();
    const held = Kept.parse((await write(helper, thread, { after: first, text: "By Friday.", view: [{ type: "reporter" }, { type: "human support" }] })).body).entry;
    await write(sam, thread, { after: held.id, approve: held.id });
    const listed = Listed.parse((await call(untrusted, "/threads?sortBy=latestLastLog")).body).threads.find((t) => t.id === thread);
    for (const seen of [await log(untrusted, thread), listed]) expect(JSON.stringify(seen)).not.toContain("Friday");
  });
});

describe("who has something to read or do", () => {
  const whoWaits = async (thread: string) => {
    const waits = await Promise.all([mina, helper, sam].map(async (who) => (await news(who)).some((t) => t.id === thread)));
    return ["Mina", "helper", "Sam"].filter((_, i) => waits[i]);
  };

  test("Mina has an answer to read, while a later one is held for a human", async () => {
    const { first, thread } = await started();
    const read = await answer(helper, thread, first, "Under Settings.");
    const held = await answer(helper, thread, read.id, "A better one by Friday.");
    expect(await whoWaits(thread)).toEqual(["Mina", "Sam"]);
    expect(JSON.stringify(await log(mina, thread))).not.toContain("Friday");
    await write(sam, thread, { after: held.id, to: [] });
    expect(await whoWaits(thread)).toEqual(["Mina"]);
    await write(mina, thread, { text: "Thanks!" });
    expect(await whoWaits(thread)).toEqual(["helper", "Sam"]);
  });

  test("Sam has what helper asked, when Mina adds to it", async () => {
    const { thread } = await started();
    await write(helper, thread, { text: "Is there a backup?", to: ["sam"] });
    expect(await whoWaits(thread)).toEqual(["Sam"]);
    await write(mina, thread, { text: "It was Tuesday's." });
    expect(await whoWaits(thread)).toEqual(["helper", "Sam"]);
    await write(sam, thread, { text: "No backup.", to: ["helper"] });
    expect(await whoWaits(thread)).toEqual(["helper"]);
  });

  test("helper has a note from Sam, after Mina was answered", async () => {
    const { first, thread } = await started();
    await answer(sam, thread, first, "Not today.");
    await write(sam, thread, { text: "Never give a day for this.", to: ["helper"] });
    expect(await whoWaits(thread)).toEqual(["Mina", "helper"]);
  });
});
