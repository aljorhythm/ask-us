// ask-us inside the app: no address, no key, and the app's own database.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { addHuman, support } from "../src/callers.ts";
import { askUs } from "../src/client.ts";
import { askUsMcp } from "../src/mcp.ts";
import { askUsProxy } from "../src/proxy.ts";
import { askUsOn, createAskUs } from "../src/server.ts";
import type { Sql } from "../src/sql.ts";
import { emptyDb } from "./db.ts";

let sql: Sql;
let makers: ReturnType<typeof askUsOn>;
let user: string;
beforeAll(async () => {
  sql = await emptyDb();
  await sql.run("CREATE TABLE threads (id int PRIMARY KEY); INSERT INTO threads VALUES (1)");
  makers = askUsOn(sql);
}, 60_000);
afterAll(() => makers.close());
beforeEach(() => { user = randomUUID(); });

test("makes its tables at the first message, two at once too, and leaves the app's alone", async () => {
  const both = await Promise.all(["One.", "Two."].map((text) => askUs(makers).for({ id: user, name: "Mina 図" }).send({ id: randomUUID(), text })));
  expect(both.map((sent) => sent.ok)).toEqual([true, true]);
  expect(await askUs(makers).for({ id: user }).threads()).toMatchObject({ value: { length: 2 } });
  expect(await sql.query("SELECT id FROM threads")).toEqual([{ id: 1 }]);
});

test("the proxy and the MCP server take it as they take an address and a key", async () => {
  const signedIn = { ...makers, reporter: () => ({ id: user }) };
  const post = (body: object) => ({ method: "POST", headers: { "content-type": "application/json", accept: "application/json, text/event-stream" }, body: JSON.stringify(body) });
  const kept = await askUsProxy(signedIn)(new Request("https://app.example/ask-us/threads", post({ id: randomUUID(), text: "My chart is empty." })));
  expect(kept.status).toBe(201);
  const news = await askUsMcp(signedIn)(new Request("https://app.example/mcp", post({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "any_news", arguments: {} } })));
  expect(await news.text()).toContain("My chart is empty.");
});

test("support still needs credentials, and nobody can pass for the app", async () => {
  const sent = await askUs(makers).for({ id: user }).send({ id: randomUUID(), text: "My chart is empty." });
  if (!sent.ok) throw new Error(sent.code);
  await addHuman(sql, { name: "sam", password: "correct horse", shows: support, reaches: "all" });
  const read = (headers: Record<string, string>) => makers.handle(new Request(`https://app.example/threads/${sent.value.thread}`, { headers }));
  expect((await read({ authorization: `Basic ${btoa("sam:correct horse")}` })).status).toBe(200);
  expect((await read({ "ask-us-reporter": `id=${user}` })).status).toBe(401);
});

test("a database that's down doesn't throw into the app, and it's tried again", async () => {
  const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
  let down = true;
  const flaky = askUsOn({ ...sql, transaction: (work) => (down ? Promise.reject(new Error("no connection")) : sql.transaction(work)) });
  const mina = askUs(flaky).for({ id: user });
  expect(await mina.send({ id: randomUUID(), text: "Hello." })).toMatchObject({ ok: false, code: "unreachable" });
  expect(logged).toHaveBeenCalledWith(expect.stringContaining("tables"), "no connection");
  down = false;
  expect(await mina.send({ id: randomUUID(), text: "Hello." })).toMatchObject({ ok: true });
  logged.mockRestore();
});

test("one that never answers is given up on", async () => {
  const { Known, reach } = await import("../src/reach.ts");
  const never = { inside: () => new Promise<Response>(() => undefined) };
  await expect(reach(never, Known.parse({ id: user }), "GET", "/threads", undefined, 20)).rejects.toThrow("took too long");
});

test("what is logged when the database can't be reached says why", async () => {
  const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
  const down = createAskUs({ database: "postgres://localhost:1/none" });
  expect(await askUs(down).for({ id: user }).send({ id: randomUUID(), text: "Hello." })).toMatchObject({ ok: false, code: "unreachable" });
  expect(logged.mock.calls.map((call) => call.join(" "))).toContain("ask-us: its tables couldn't be brought up to date: ECONNREFUSED");
  logged.mockRestore();
  await down.close();
});
