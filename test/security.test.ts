// Attacks: reaching what isn't yours by its id (BOLA), and getting SQL in through what is sent.
import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, test } from "vitest";
import { z } from "zod";
import { addHuman, addKey, support } from "../src/callers.ts";
import { askUs } from "../src/client.ts";
import { handler } from "../src/http.ts";
import { askUsProxy } from "../src/proxy.ts";
import { askUsOn } from "../src/server.ts";
import type { Query, Sql } from "../src/sql.ts";
import { testDb } from "./db.ts";

type Headers = Record<string, string>;
const toAll = [{ type: "reporter" as const }, ...support];
const masterKey = "a-master-key-that-is-only-for-the-tests";
/** Every query that was sent, as text: what is in one came from the code, and what people send has to go beside it. */
const queries = new Set<string>();
let sql: Sql;
let handle: (request: Request) => Promise<Response>;
let app: string;
let mina: Headers, dana: Headers, helper: Headers, sam: Headers, kim: Headers;

const watched = (db: Query): Query => ({ query: (text, values) => { queries.add(text); return db.query(text, values); }, run: (script) => db.run(script) });

beforeAll(async () => {
  const db = await testDb();
  sql = { ...watched(db), transaction: (work) => db.transaction((tx) => work(watched(tx))), close: () => db.close() };
  handle = handler(sql, { masterKey });
  app = await addKey(sql, { type: "app", name: "app" });
  mina = { authorization: `Bearer ${app}`, "ask-us-reporter": "id=u2&name=Mina" };
  dana = { authorization: `Bearer ${app}`, "ask-us-reporter": "id=u3&name=Dana" };
  helper = { authorization: `Bearer ${await addKey(sql, { type: "agent support", name: "helper", shows: toAll })}` };
  await addHuman(sql, { name: "Sam", password: "correct horse", shows: toAll, reaches: "all" });
  await addHuman(sql, { name: "Kim", password: "correct horse", shows: toAll });
  sam = { authorization: `Basic ${btoa("Sam:correct horse")}` };
  kim = { authorization: `Basic ${btoa("Kim:correct horse")}` };
}, 60_000);

async function call(who: Headers, method: string, path: string, body?: unknown) {
  const response = await handle(new Request(`http://ask-us.test${path}`, { method, headers: who, ...(body !== undefined && { body: JSON.stringify(body) }) }));
  return { status: response.status, text: await response.text() };
}
const Whole = z.object({ thread: z.object({ id: z.string() }) });
async function minas() {
  const first = randomUUID();
  const thread = Whole.parse(JSON.parse((await call(mina, "POST", "/threads", { id: first, text: "Only mine." })).text)).thread.id;
  const held = randomUUID();
  await call(helper, "POST", `/threads/${thread}/log`, { id: held, after: first, text: "By Friday.", view: toAll });
  return { thread, first, held };
}
const log = (thread: string) => sql.query("SELECT id, text FROM ask_us.entries WHERE thread = $1 ORDER BY n", [thread]);

describe("someone else's thread, by its id", () => {
  test("whoever can't reach it gets the same answer as for one that was never there, and changes nothing", async () => {
    const { thread, first, held } = await minas();
    const before = await log(thread);
    for (const who of [dana, kim]) {
      const tries: [string, string, object?][] = [
        ["GET", ""],
        ["POST", "/log", { id: randomUUID(), text: "Hello." }],
        ...(who === kim ? [
          ["POST", "/log", { id: randomUUID(), after: held, text: "Mine now.", view: toAll }],
          ["POST", "/log", { id: randomUUID(), after: held, approve: held }],
          ["POST", "/log", { id: randomUUID(), after: held, to: [] }],
          ["POST", "/log", { id: randomUUID(), text: "Let me in.", to: ["Kim"] }],
          ["POST", "/log", { id: held, after: first, text: "By Friday.", view: toAll }], // the same as was sent by helper
        ] satisfies [string, string, object][] : []),
      ];
      for (const [method, path, body] of tries) {
        const theirs = await call(who, method, `/threads/${thread}${path}`, body);
        expect(theirs).toEqual(await call(who, method, `/threads/${randomUUID()}${path}`, body));
        expect(theirs.status).toBe(404);
      }
      for (const query of ["", "?limit=100", ...(who === kim ? ["?reporter=u2", "?waitingOn=me", "?waitingOn=Sam", "?waitingOn=reporter"] : ["?news=true"])]) expect((await call(who, "GET", `/threads${query}`)).text).not.toContain(thread);
    }
    expect(await log(thread)).toEqual(before);
  });

  test("an entry's id from one thread is no use in another, and isn't given away", async () => {
    const [one, other] = [await minas(), await minas()];
    for (const body of [{ after: one.held, text: "Hi.", view: toAll }, { after: other.held, approve: one.held }]) {
      const tried = await call(sam, "POST", `/threads/${other.thread}/log`, { id: randomUUID(), ...body });
      expect([tried.status, tried.text.includes(one.thread)]).toEqual([400, false]);
    }
    // Dana sends Mina's entry again, word for word: nothing of Mina's comes back.
    const again = await call(dana, "POST", "/threads", { id: one.first, text: "Only mine." });
    expect([again.status, again.text.includes(one.thread)]).toEqual([409, false]);
  });

  test("the reporter never learns that an answer was held, nor can they see it, ask for it or approve it", async () => {
    const { thread, held } = await minas();
    for (const path of [`/threads/${thread}`, "/threads", "/threads?news=true"]) expect((await call(mina, "GET", path)).text).not.toMatch(new RegExp(`${held}|By Friday|approval|waitingOn`));
    for (const body of [{ approve: held }, { text: "x", after: held }, { text: "x", view: toAll }]) expect((await call(mina, "POST", `/threads/${thread}/log`, { id: randomUUID(), ...body })).status).toBe(400);
  });

  test("deleting a person deletes only their own", async () => {
    const { thread } = await minas();
    expect((await call(dana, "DELETE", "/reporter")).status).toBe(204);
    for (const who of [helper, sam, kim]) expect((await call(who, "DELETE", "/reporter")).status).toBe(403);
    expect(await log(thread)).toHaveLength(2);
  });
});

describe("passing for someone else", () => {
  test("nothing a person sends through the app's proxy changes who they are", async () => {
    const { thread } = await minas();
    const proxy = askUsProxy({ inside: askUsOn(sql).inside, reporter: () => ({ id: "u3" }) });
    const sent = { headers: { "ask-us-reporter": "id=u2", authorization: `Bearer ${app}`, "x-forwarded-user": "u2" } };
    for (const path of ["/threads", "/threads?news=true"]) expect(await (await proxy(new Request(`https://app.example/ask-us${path}`, sent))).text()).not.toContain(thread);
    expect((await proxy(new Request("https://app.example/ask-us/threads?reporter=u2", sent))).status).toBe(400);
    for (const path of [`/threads/${thread}`, `/threads/${thread}%2F..`, `/threads/..%2Freporter`]) expect((await proxy(new Request(`https://app.example/ask-us${path}`, sent))).status).toBe(404);
    // Out of /threads there is only how to use it, which anyone may read.
    expect(await (await proxy(new Request("https://app.example/ask-us/threads/%2e%2e/support", sent))).text()).toContain("Tell the makers of this app");
  });

  test("an id that would mean more in the header is only an id", async () => {
    const { thread } = await minas();
    for (const id of ["u3&id=u2", "u2 ", "U2", "u2\u0000", "%75%32", "u2&name=Mina"]) {
      const read = await askUs(askUsOn(sql)).for({ id }).thread(thread);
      expect(read.ok).toBe(false);
    }
  });
});

test("nothing that is sent becomes part of a query, whatever field it's in", async () => {
  const { thread, first } = await minas();
  const mark = "zq9";
  const attack = `${mark}'); DROP TABLE ask_us.entries; -- " $1 \\`;
  const inUrl = encodeURIComponent(attack);
  queries.clear();
  const reporter: Headers = { authorization: `Bearer ${app}`, "ask-us-reporter": new URLSearchParams({ id: attack, name: attack, role: attack, ref: attack }).toString() };
  const own = randomUUID();
  const kept = await call(reporter, "POST", "/threads", { id: own, text: attack, refs: [{ kind: attack, ref: attack }], data: { [attack]: attack } });
  expect(kept.status).toBe(201);
  expect(Whole.parse(JSON.parse((await call(reporter, "GET", `/threads/${Whole.parse(JSON.parse(kept.text)).thread.id}`)).text))).toBeTruthy();
  for (const who of [sam, helper, kim, reporter]) {
    for (const query of ["waitingOn", "reporter", "news", "limit", "sortBy", mark]) await call(who, "GET", `/threads?${query}=${inUrl}`);
    await call(who, "GET", `/threads/${inUrl}`);
    await call(who, "POST", `/threads/${inUrl}/log`, { id: randomUUID(), text: attack });
    for (const body of [{ id: attack, text: "x" }, { to: [attack] }, { after: attack, text: "x", view: toAll }, { approve: attack, after: first }, { text: "x", view: [{ type: attack }] }, { text: attack, view: [{ type: "human support", identity: { provider: attack, id: attack } }] }]) await call(who, "POST", `/threads/${thread}/log`, { id: randomUUID(), ...body });
  }
  for (const authorization of [`Bearer ${btoa(attack)}`, `Basic ${btoa(`${attack}:${attack}`)}`]) expect((await call({ authorization }, "GET", "/threads")).status).toBe(401);
  for (const method of ["PUT", "DELETE"]) expect((await call({ authorization: `Bearer ${masterKey}` }, method, `/agents/${inUrl}`)).status).toBeGreaterThanOrEqual(400);
  expect((await call(reporter, "DELETE", "/reporter")).status).toBe(204);

  expect(queries.size).toBeGreaterThan(10);
  expect([...queries].filter((text) => text.includes(mark))).toEqual([]);
  expect(await log(thread)).not.toHaveLength(0);
}, 60_000);
