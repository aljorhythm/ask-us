// Someone on support, whom the app has signed in, is who the app's id says: a name can change, and go to someone else.
import { randomUUID } from "node:crypto";
import { beforeAll, expect, test } from "vitest";
import { z } from "zod";
import { addHuman, addKey, support } from "../src/callers.ts";
import { askUs } from "../src/client.ts";
import { askUsOn } from "../src/server.ts";
import type { Sql } from "../src/sql.ts";
import { testDb } from "./db.ts";

let sql: Sql;
let makers: ReturnType<typeof askUsOn>;
beforeAll(async () => {
  sql = await testDb();
  makers = askUsOn(sql);
  await addKey(sql, { type: "agent support", name: "helper" });
}, 60_000);

type Human = Parameters<typeof makers.support>[0];
const ask = async (who: Human, path: string, body?: object) => {
  const response = await makers.support(who).inside(new Request(`http://ask-us${path}`, body && { method: "POST", body: JSON.stringify({ id: randomUUID(), ...body }) }));
  return { status: response.status, text: await response.text() };
};
const sam: Human = { id: "1", name: "Sam", reaches: "all" };
const started = async () => {
  const sent = await askUs(makers).for({ id: "u2" }).send({ id: randomUUID(), text: "Only for support." });
  if (!sent.ok) throw new Error(sent.code);
  return sent.value.thread;
};
const onSupport = async () => z.object({ support: z.array(z.object({ name: z.string() })) }).parse(JSON.parse((await ask(sam, "/support")).text)).support.map((s) => s.name);

test("someone who gets another's name doesn't get their threads, and is told why they're refused", async () => {
  const thread = await started();
  await ask({ id: "1001", name: "Kim" }, "/threads");
  await ask(sam, `/threads/${thread}/log`, { text: "Yours?", to: ["Kim"] });
  const other = await ask({ id: "2002", name: "Kim" }, `/threads/${thread}`);
  expect([other.status, other.text.includes("Only for support")]).toEqual([400, false]);
  expect(other.text).toContain("another name");
  expect((await ask({ id: "1001", name: "Kim" }, `/threads/${thread}`)).status).toBe(200);
});

test("someone who changes their name keeps their threads, and is tagged by the new one", async () => {
  const thread = await started();
  await ask({ id: "1002", name: "Lee" }, "/threads");
  await ask(sam, `/threads/${thread}/log`, { text: "Yours?", to: ["Lee"] });
  expect((await ask({ id: "1002", name: "Leigh" }, `/threads/${thread}`)).status).toBe(200);
  expect(await onSupport()).toContain("Leigh");
  expect(await onSupport()).not.toContain("Lee");
});

test("a new name that is someone else's is refused, and they don't go on under another", async () => {
  await ask({ id: "1003", name: "Ola" }, "/threads");
  for (const name of ["Sam", "helper"]) {
    const refused = await ask({ id: "1003", name }, "/threads");
    expect([refused.status, refused.text.includes(`called ${name} here`)]).toEqual([400, true]);
  }
  expect((await ask({ id: "1003", name: "Ola" }, "/threads")).status).toBe(200);
});

test("only an id says who someone is: whoever was added by name alone isn't matched by it", async () => {
  await sql.query("UPDATE ask_us.callers SET app_id = NULL WHERE name = 'Ola'"); // as it was before the app gave ids
  expect((await ask({ id: "1003", name: "Ola" }, "/threads")).status).toBe(400);
  expect(await sql.query("SELECT app_id FROM ask_us.callers WHERE name = 'Ola'")).toEqual([{ app_id: null }]);
});

test("a human with a password of their own isn't the app's to sign in", async () => {
  await addHuman(sql, { name: "Pat", password: "correct horse", shows: support, reaches: "all" });
  expect((await ask({ id: "1004", name: "Pat" }, "/threads")).status).toBe(400);
});

test.each([`{"name":"Bo"}`, `{"id":"","name":"Bo"}`, `{"id":"5"}`, `{"id":"5","name":" "}`, `{"id":"5","name":"support"}`, `{"id":"5","name":"Bo","reaches":"everything"}`])("what can't be used is refused, and nobody is added: %s", async (said) => {
  const before = await onSupport();
  const who: Human = { id: "", name: "" };
  for (const field of ["id", "name"]) Reflect.deleteProperty(who, field);
  for (const [field, value] of Object.entries(z.record(z.string(), z.unknown()).parse(JSON.parse(said)))) Reflect.set(who, field, value); // as from JavaScript
  expect((await ask(who, "/threads")).status).toBe(400);
  expect(await onSupport()).toEqual(before);
});

test("their first requests, all at once, add them once", async () => {
  expect((await Promise.all([1, 2, 3].map(() => ask({ id: "1005", name: "Cy" }, "/threads")))).map((r) => r.status)).toEqual([200, 200, 200]);
  expect(await sql.query("SELECT app_id FROM ask_us.callers WHERE name = 'Cy'")).toEqual([{ app_id: "1005" }]);
});
