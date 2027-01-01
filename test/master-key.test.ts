import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, test } from "vitest";
import { z } from "zod";
import { ownApp } from "../app/app.ts";
import { addHuman, addKey, support } from "../src/callers.ts";
import { handler } from "../src/http.ts";
import { AgentOut } from "../src/openapi.ts";
import { askUsOn } from "../src/server.ts";
import type { Sql } from "../src/sql.ts";
import { testDb } from "./db.ts";

const masterKey = "a-master-key-that-is-only-for-the-tests";
let sql: Sql;
let handle: (request: Request) => Promise<Response>;
let app: string, sam: string;

beforeAll(async () => {
  sql = await testDb();
  handle = handler(sql, { masterKey });
  app = `Bearer ${await addKey(sql, { type: "app", name: "app" })}`;
  await addHuman(sql, { name: "sam", password: "correct horse", shows: [...support, { type: "reporter" }], reaches: "all" });
  sam = `Basic ${btoa("sam:correct horse")}`;
}, 60_000);

const master = `Bearer ${masterKey}`;
const send = (method: string, path: string, authorization?: string, body?: object, more: Record<string, string> = {}) =>
  handle(new Request(`http://ask-us.test${path}`, { method, headers: { ...(authorization && { authorization }), ...more }, ...(body && { body: JSON.stringify(body) }) }));
const keyFor = async (name: string) => {
  const given = await send("PUT", `/agents/${name}`, master);
  expect(given.status).toBe(200);
  return `Bearer ${AgentOut.parse(await given.json()).key}`;
};
const refusal = async (response: Response) => [response.status, z.object({ error: z.object({ code: z.string() }) }).parse(await response.json()).error.code];

describe("the master key", () => {
  test("gives an agent a key, and what it answers with that key still waits for a human", async () => {
    const helper = await keyFor("helper");
    const first = randomUUID();
    const started = await send("POST", "/threads", app, { id: first, text: "My chart is empty." }, { "ask-us-reporter": "id=u2&name=Mina" });
    const { thread } = z.object({ thread: z.object({ id: z.string() }) }).parse(await started.json());
    const answered = await send("POST", `/threads/${thread.id}/log`, helper, { id: randomUUID(), after: first, text: "Our bug, sorry.", view: [{ type: "reporter" }, ...support] });
    expect(await answered.json()).toMatchObject({ entry: { actor: { type: "agent support", name: "helper" }, approval: { neededFrom: "human" } } });
    expect(await (await send("GET", "/support", sam)).json()).toMatchObject({ support: [{ name: "helper", type: "agent support", mayAnswer: true }, { name: "sam" }] });
  });

  test("gives the same agent a new key, and the one before stops working", async () => {
    const before = await keyFor("second");
    const identity = () => sql.query("SELECT id FROM ask_us.callers WHERE name = 'second'");
    const was = await identity();
    const after = await keyFor("second");
    expect(await identity()).toEqual(was);
    expect([(await send("GET", "/threads", before)).status, (await send("GET", "/threads", after)).status]).toEqual([401, 200]);
  });

  test("takes an agent's key away, and can give it one again", async () => {
    const third = await keyFor("third");
    expect((await send("DELETE", "/agents/third", master)).status).toBe(204);
    expect((await send("GET", "/threads", third)).status).toBe(401);
    expect((await send("GET", "/threads", await keyFor("third"))).status).toBe(200);
    expect(await refusal(await send("DELETE", "/agents/nobody", master))).toEqual([404, "not_found"]);
  });

  test("opens nothing else", async () => {
    for (const [method, path] of [["GET", "/threads"], ["GET", "/support"], ["DELETE", "/reporter"]] as const) {
      expect(await refusal(await send(method, path, master))).toEqual([401, "unknown_caller"]);
    }
  });

  test("is the only thing that can do this", async () => {
    const agent = await keyFor("fourth");
    for (const authorization of [undefined, agent, app, sam, `${master}x`, "Bearer ", masterKey]) {
      expect(await refusal(await send("PUT", "/agents/fifth", authorization))).toEqual([401, "unknown_caller"]);
      expect(await refusal(await send("DELETE", "/agents/fourth", authorization))).toEqual([401, "unknown_caller"]);
    }
    expect((await send("GET", "/threads", agent)).status).toBe(200);
  });

  test("never touches the app or a human, nor gives a name that means something else", async () => {
    for (const name of ["app", "sam", "support", "human", "a%20b", "x".repeat(61)]) {
      expect(await refusal(await send("PUT", `/agents/${name}`, master))).toEqual([400, "invalid"]);
    }
    expect(await refusal(await send("DELETE", "/agents/sam", master))).toEqual([404, "not_found"]);
    expect((await send("GET", "/threads", sam)).status).toBe(200);
  });

  test("without one, nobody can, and a short one is refused at the start", async () => {
    const without = handler(sql);
    expect((await without(new Request("http://ask-us.test/agents/helper", { method: "PUT", headers: { authorization: "Bearer undefined" } }))).status).toBe(401);
    expect(() => handler(sql, { masterKey: "short" })).toThrow("32");
    expect(() => handler(sql, { masterKey: "" })).toThrow("32");
    expect(() => handler(sql, { masterKey: "a master key with spaces in it, which no header can carry" })).toThrow("32");
  });

  test("works on ask-us's own app, at /support", async () => {
    const own = ownApp({ makers: askUsOn(sql, { masterKey }), onSupport: [], signedIn: () => Promise.resolve(undefined) });
    const given = await own(new Request("https://ask-us.example/support/agents/hosted", { method: "PUT", headers: { authorization: master } }));
    expect(AgentOut.parse(await given.json()).name).toBe("hosted");
  });
});
