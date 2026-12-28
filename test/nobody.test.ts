import { randomUUID } from "node:crypto";
import { beforeAll, expect, test } from "vitest";
import { z } from "zod";
import type { Match } from "../src/actor.ts";
import { addHuman, addKey, support } from "../src/callers.ts";
import { handler } from "../src/http.ts";
import { testDb } from "./db.ts";

const Kept = z.object({ entry: z.looseObject({ expectedActors: z.array(z.object({ type: z.string() })).optional() }) });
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
  await addHuman(sql, { name: "sam", password: "correct horse", shows: toAll });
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
const waits = async (who: Record<string, string>, thread: string) => Listed.parse((await call(who, "/threads?expectedActor=me")).body).threads.some((t) => t.id === thread);
const refused = (r: { status: number; body: unknown }) => [r.status, Failed.parse(r.body).error.code];

test("support that may answer says nothing is owed, and nobody has the thread to do", async () => {
  const { first, thread } = await started();
  const kept = await write(sam, thread, { after: first, expectedActors: [] });
  expect([kept.status, Kept.parse(kept.body).entry.expectedActors]).toEqual([201, []]);
  for (const who of [mina, helper, sam]) expect(await waits(who, thread)).toBe(false);
});

test("the reporter writes again, and support is expected again", async () => {
  const { first, thread } = await started();
  await write(sam, thread, { after: first, expectedActors: [], text: "She has what she needs." });
  await write(mina, thread, { text: "One more thing." });
  expect(await waits(helper, thread)).toBe(true);
});

test("neither support that may not answer nor the reporter can say it", async () => {
  const { first, thread } = await started();
  expect(refused(await write(helper, thread, { after: first, expectedActors: [] }))).toEqual([403, "not_allowed"]);
  expect(refused(await write(mina, thread, { expectedActors: [] }))).toEqual([403, "not_allowed"]);
  expect(await waits(helper, thread)).toBe(true);
});

test("what someone hasn't read can't be let go of", async () => {
  const { first, thread } = await started();
  await write(mina, thread, { text: "Wait, it's empty again." });
  expect(refused(await write(sam, thread, { after: first, expectedActors: [] }))).toEqual([409, "newer_entry"]);
  expect(refused(await write(sam, thread, { expectedActors: [] }))).toEqual([400, "invalid"]);
});

test("an agent can't let go of a thread where its answer waits for a human, and a human can", async () => {
  const { first, thread } = await started();
  const held = randomUUID();
  await write(trusted, thread, { id: held, after: first, text: "Fixed by Friday.", view: toAll });
  expect(refused(await write(trusted, thread, { after: held, expectedActors: [] }))).toEqual([403, "not_allowed"]);
  expect(await waits(sam, thread)).toBe(true);
  expect((await write(sam, thread, { after: held, expectedActors: [] })).status).toBe(201);
});

test("it can't name anyone, or go with something for the reporter to view", async () => {
  const { first, thread } = await started();
  expect(refused(await write(sam, thread, { after: first, text: "x", expectedActors: [{ type: "human support" }] }))).toEqual([400, "invalid"]);
  expect(refused(await write(sam, thread, { after: first, text: "x", view: toAll, expectedActors: [] }))).toEqual([400, "invalid"]);
});
