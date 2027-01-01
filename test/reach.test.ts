// Who on support reaches a thread (docs/design.md, "Who can reach a thread").
import { randomUUID } from "node:crypto";
import { beforeAll, expect, test } from "vitest";
import { z } from "zod";
import { addHuman, addKey, support } from "../src/callers.ts";
import { handler } from "../src/http.ts";
import { askUsOn } from "../src/server.ts";
import type { Sql } from "../src/sql.ts";
import { testDb } from "./db.ts";

const toAll = [{ type: "reporter" as const }, ...support];
type Headers = Record<string, string>;
let sql: Sql;
let handle: (request: Request) => Promise<Response>;
let mina: Headers, helper: Headers;
const human = (name: string): Headers => ({ authorization: `Basic ${btoa(`${name}:correct horse`)}` });
const [sam, kim, lee] = [human("Sam"), human("Kim"), human("Lee")];

beforeAll(async () => {
  sql = await testDb();
  handle = handler(sql, { check: () => Promise.resolve({ passed: false, why: "always" }) });
  mina = { authorization: `Bearer ${await addKey(sql, { type: "app", name: "app" })}`, "ask-us-reporter": "id=u2&name=Mina" };
  helper = { authorization: `Bearer ${await addKey(sql, { type: "agent support", name: "helper", shows: toAll })}` };
  await addHuman(sql, { name: "Sam", password: "correct horse", shows: toAll, reaches: "all" });
  for (const name of ["Kim", "Lee"]) await addHuman(sql, { name, password: "correct horse", shows: toAll });
}, 60_000);

const Listed = z.object({ threads: z.array(z.object({ id: z.string() })) });
const Whole = z.object({ thread: z.object({ id: z.string(), log: z.array(z.object({ id: z.string() })) }) });
const Failed = z.object({ error: z.object({ code: z.string() }) });

async function call(who: Headers, path: string, body?: object) {
  const response = await handle(new Request(`http://ask-us.test${path}`, { headers: who, ...(body && { method: "POST", body: JSON.stringify(body) }) }));
  const answered: unknown = await response.json();
  return { status: response.status, body: answered };
}
async function started() {
  const first = randomUUID();
  return { first, thread: Whole.parse((await call(mina, "/threads", { id: first, text: "My chart is empty." })).body).thread.id };
}
async function write(who: Headers, thread: string, entry: object) {
  const id = randomUUID();
  return { id, ...(await call(who, `/threads/${thread}/log`, { id, ...entry })) };
}
const lists = async (who: Headers, thread: string, query = "") => Listed.parse((await call(who, `/threads?sortBy=latestLastLog${query}`)).body).threads.some((t) => t.id === thread);
const refused = ({ status, body }: { status: number; body: unknown }) => [status, Failed.parse(body).error.code];
const notThere = [404, "not_found"];

test("whoever reaches all finds a new thread, and a human who reaches what they're tagged in isn't told there is one", async () => {
  const { first, thread } = await started();
  for (const who of [helper, sam]) expect(await lists(who, thread, "&waitingOn=me")).toBe(true);
  for (const query of ["", "&waitingOn=me", "&reporter=u2"]) expect(await lists(kim, thread, query)).toBe(false);
  expect(refused(await call(kim, `/threads/${thread}`))).toEqual(notThere);
  expect(refused(await write(kim, thread, { text: "A note." }))).toEqual(notThere);
  expect(refused(await write(kim, thread, { after: first, text: "An answer.", view: toAll }))).toEqual(notThere);
  expect(refused(await call(kim, `/threads/${randomUUID()}`))).toEqual(notThere); // the same as one that was never there
});

test("tagging someone by name lets them in, to all that was written, and nobody else", async () => {
  const { first, thread } = await started();
  const note = await write(helper, thread, { text: "A skipped day draws nothing.", to: ["Kim"] });
  expect(await lists(kim, thread, "&waitingOn=me")).toBe(true);
  expect(Whole.parse((await call(kim, `/threads/${thread}`)).body).thread.log.map((e) => e.id)).toEqual([first, note.id]);
  expect((await write(kim, thread, { after: note.id, text: "Our bug, sorry.", view: toAll })).status).toBe(201);
  expect(await lists(lee, thread)).toBe(false);
  expect(refused(await call(lee, `/threads/${thread}`))).toEqual(notThere);
});

test("once in, still in: they answered, and see it when the reporter writes again", async () => {
  const { thread } = await started();
  const note = await write(sam, thread, { text: "Yours?", to: ["Kim"] });
  await write(kim, thread, { after: note.id, text: "Fixed.", view: toAll });
  expect(await lists(kim, thread)).toBe(true);
  await write(mina, thread, { text: "Still empty." });
  expect(await lists(kim, thread, "&waitingOn=me")).toBe(true);
});

test("whoever was let in can let in someone else", async () => {
  const { thread } = await started();
  await write(sam, thread, { text: "Yours?", to: ["Kim"] });
  expect((await write(kim, thread, { text: "Lee knows this.", to: ["Lee"] })).status).toBe(201);
  expect((await call(lee, `/threads/${thread}`)).status).toBe(200);
});

test("an answer that waits for a human lets nobody in, and only who reaches its thread can approve it", async () => {
  const { first, thread } = await started();
  const held = await write(helper, thread, { after: first, text: "Fixed by Friday.", view: toAll, to: ["Kim"] });
  expect(await lists(kim, thread, "&waitingOn=me")).toBe(false);
  expect(refused(await write(kim, thread, { after: held.id, approve: held.id }))).toEqual(notThere);
  expect((await write(sam, thread, { after: held.id, approve: held.id })).status).toBe(201);
  expect(await lists(kim, thread, "&waitingOn=me")).toBe(true); // what it tags counts from then on
});

test("an entry that isn't for them is still left out of a thread they reach", async () => {
  const { first, thread } = await started();
  const secret = await write(sam, thread, { text: "For the agents.", view: [{ type: "agent support" }] });
  const note = await write(sam, thread, { text: "Yours?", to: ["Kim"] });
  const seen = Whole.parse((await call(kim, `/threads/${thread}`)).body).thread.log.map((e) => e.id);
  expect(seen).toEqual([first, note.id]);
  expect(seen).not.toContain(secret.id);
});

test("support is told who reaches what", async () => {
  expect((await call(kim, "/support")).body).toMatchObject({ support: [{ name: "Kim", reaches: "tagged" }, { name: "Lee", reaches: "tagged" }, { name: "Sam", reaches: "all" }, { name: "helper", reaches: "all" }] });
});

test("the app says it for its own humans, each time, and someone new reaches what they're tagged in", async () => {
  const { thread } = await started();
  const makers = askUsOn(sql);
  const reads = async (as: Parameters<typeof makers.support>[0]) => (await makers.support(as).inside(new Request(`http://ask-us.test/threads/${thread}`))).status;
  expect(await reads({ id: "Bo", name: "Bo" })).toBe(404);
  expect(await reads({ id: "Bo", name: "Bo", reaches: "all" })).toBe(200);
  expect(await reads({ id: "Bo", name: "Bo" })).toBe(200); // left out: as it was
  expect(await reads({ id: "Bo", name: "Bo", reaches: "tagged" })).toBe(404);
  expect(await reads({ id: "Cy", name: "Cy", reaches: "all" })).toBe(200); // from their first request
});

test("whoever was on support before this came reaches all: nobody loses what they had", async () => {
  // As the version before this one adds someone, which is also how it left them.
  await sql.query("INSERT INTO ask_us.callers (id, type, name, shows, secret) SELECT '00000000-0000-4000-8000-000000000001', type, 'Before', shows, secret FROM ask_us.callers WHERE name = 'Kim'");
  const { thread } = await started();
  expect((await call(human("Before"), `/threads/${thread}`)).status).toBe(200);
  await sql.query("DELETE FROM ask_us.callers WHERE name = 'Before'");
});
