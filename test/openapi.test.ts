import { randomUUID } from "node:crypto";
import { beforeAll, expect, test } from "vitest";
import { z } from "zod";
import type { Match } from "../src/actor.ts";
import { addHuman, addKey, support } from "../src/callers.ts";
import { handler } from "../src/http.ts";
import { ErrorOut, KeptOut, SupportOut, TakenOut, ThreadOut, ThreadsOut } from "../src/openapi.ts";
import { testDb } from "./db.ts";

let handle: (request: Request) => Promise<Response>;
let mina: Record<string, string>, helper: Record<string, string>, sam: Record<string, string>;
const toAll: Match[] = [{ type: "reporter" }, ...support];

beforeAll(async () => {
  const sql = await testDb();
  handle = handler(sql);
  mina = { authorization: `Bearer ${await addKey(sql, { type: "app", name: "app" })}`, "ask-us-reporter": "id=u2&name=Mina&role=admin&ref=https%3A%2F%2Fapp.example" };
  helper = { authorization: `Bearer ${await addKey(sql, { type: "agent support", name: "helper", shows: toAll })}` };
  await addHuman(sql, { name: "sam", password: "correct horse", shows: toAll, reaches: "all" });
  sam = { authorization: `Basic ${btoa("sam:correct horse")}` };
}, 60_000);

const call = async (headers: Record<string, string>, path: string, body?: object): Promise<unknown> =>
  (await handle(new Request(`http://ask-us.test${path}`, { headers, ...(body ? { method: "POST", body: JSON.stringify(body) } : {}) }))).json();

const Described = z.looseObject({ openapi: z.string(), paths: z.record(z.string(), z.record(z.string(), z.looseObject({ responses: z.record(z.string(), z.unknown()) }))) });

test("anyone can read the description, and it has every call", async () => {
  const described = Described.parse(await call({}, "/openapi.json"));
  expect(Object.entries(described.paths).flatMap(([path, calls]) => Object.keys(calls).map((method) => `${method} ${path}`)).sort()).toEqual([
    "delete /agents/{name}", "delete /reporter", "get /", "get /health", "get /openapi.json", "get /support", "get /threads", "get /threads/{id}", "post /threads", "post /threads/next", "post /threads/{id}/log", "put /agents/{name}",
  ]);
});

test("every reference in it leads somewhere", async () => {
  const text = JSON.stringify(await call({}, "/openapi.json"));
  const { components } = z.object({ components: z.object({ schemas: z.record(z.string(), z.unknown()) }) }).parse(JSON.parse(text));
  const used = [...text.matchAll(/"\$ref":"([^"]+)"/g)].map((m) => m[1]);
  expect(used.length).toBeGreaterThan(0);
  for (const ref of used) expect(Object.keys(components.schemas).map((name) => `#/components/schemas/${name}`)).toContain(ref);
});

test("what is really sent is what it describes, with nothing extra", async () => {
  const first = randomUUID(), held = randomUUID();
  const { thread } = ThreadOut.parse(await call(mina, "/threads", { id: first, text: "Empty", refs: [{ kind: "page", ref: "x" }], data: { a: 1 } }));
  SupportOut.parse(await call(helper, "/support"));
  KeptOut.parse(await call(helper, `/threads/${thread.id}/log`, { id: held, after: first, text: "Friday", view: toAll }));
  KeptOut.parse(await call(sam, `/threads/${thread.id}/log`, { id: randomUUID(), after: held, approve: held }));
  const [one, two] = [{ ...helper, "ask-us-session": "one" }, { ...helper, "ask-us-session": "two" }];
  const second = ThreadOut.parse(await call(mina, "/threads", { id: randomUUID(), text: "Dark mode?" })).thread;
  const take = async (who: Record<string, string>) => TakenOut.parse(await (await handle(new Request("http://ask-us.test/threads/next", { method: "POST", headers: who }))).json()).thread;
  expect([(await take(one))?.id, await take(two)]).toEqual([second.id, null]);
  expect(ErrorOut.parse(await call(two, `/threads/${second.id}/log`, { id: randomUUID(), text: "Me too." })).error.retryAt).toBeDefined();
  KeptOut.parse(await call(one, `/threads/${second.id}/log`, { id: randomUUID(), text: "Looking." }));
  for (const who of [mina, helper]) {
    ThreadOut.parse(await call(who, `/threads/${thread.id}`));
    ThreadsOut.parse(await call(who, "/threads"));
  }
  ErrorOut.parse(await call({}, "/threads"));
});
