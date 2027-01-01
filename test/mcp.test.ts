import { randomUUID } from "node:crypto";
import { Client, InMemoryTransport, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { Client as OldClient } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport as OldTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { McpServer as OldServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { McpServer } from "@modelcontextprotocol/server";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { z } from "zod";
import type { Match } from "../src/actor.ts";
import { addHuman, addKey, support } from "../src/callers.ts";
import { askUs } from "../src/client.ts";
import { askUsMcp, feedbackTools } from "../src/mcp.ts";
import { listen, serve } from "../src/server.ts";
import { testDb } from "./db.ts";

const all: Match[] = [{ type: "reporter" }, ...support];
let ask: Awaited<ReturnType<typeof serve>>;
let url: string, key: string, helper: string;
let user: string;

beforeAll(async () => {
  const sql = await testDb();
  key = await addKey(sql, { type: "app", name: "app" });
  helper = `Bearer ${await addKey(sql, { type: "agent support", name: "helper", shows: all })}`;
  await addHuman(sql, { name: "Sam", password: "correct horse", shows: all, reaches: "all" });
  ask = await serve(sql, 0, { check: () => Promise.resolve({ passed: true }) });
  url = `http://localhost:${String(ask.port)}`;
}, 60_000);
afterAll(() => ask.close());
beforeEach(() => { user = randomUUID(); });

const sam = `Basic ${btoa("Sam:correct horse")}`;
const write = async (authorization: string, thread: string, body: object) => {
  const kept = await fetch(`${url}/threads/${thread}/log`, { method: "POST", headers: { authorization }, body: JSON.stringify({ id: randomUUID(), ...body }) });
  expect(kept.status).toBe(201);
};
const Read = z.object({ thread: z.object({ waitingOn: z.array(z.string()), log: z.array(z.object({ id: z.string(), text: z.string().optional(), refs: z.array(z.unknown()).optional() })) }) });
const read = async (thread: string) => Read.parse(await (await fetch(`${url}/threads/${thread}`, { headers: { authorization: sam } })).json()).thread;
const answer = async (authorization: string, thread: string, text: string, more = {}) => {
  await write(authorization, thread, { after: (await read(thread)).log.at(-1)?.id, view: all, text, ...more });
};

/** They need an id, which most tests say nothing about. */
const writes = ["tell_the_makers", "support_note", "support_answer", "support_approve"];
const Said = z.object({ content: z.tuple([z.object({ text: z.string() })]), isError: z.boolean().optional() });
type Call = (tool: string, input?: Record<string, unknown>) => Promise<{ text: string; isError: boolean }>;
const caller = (client: { callTool(call: { name: string; arguments: Record<string, unknown> }): Promise<unknown> }): Call => async (name, input = {}) => {
  const { content: [{ text }], isError = false } = Said.parse(await client.callTool({ name, arguments: writes.includes(name) ? { id: randomUUID(), ...input } : input }));
  return { text, isError };
};

async function connect(more: { readOnly?: boolean; url?: string; key?: string } = {}) {
  const server = new McpServer({ name: "app", version: "1" });
  feedbackTools(server, { feedback: askUs({ url: more.url ?? url, key: more.key ?? key }), reporter: { id: user, name: "Mina" }, ...(more.readOnly && { readOnly: true }) });
  const client = new Client({ name: "agent", version: "1" });
  const [here, there] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(there), client.connect(here)]);
  return { client, call: caller(client) };
}
const threadIn = (text: string) => /[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/.exec(text)?.[0] ?? "";
const timeless = (text: string) => text.replace(/\d{4}-\d\d-\d\d \d\d:\d\d UTC/g, "<time>").replace(/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/g, "<id>");

describe("the two tools", () => {
  test("bring what the person said to support, and the answer back", async () => {
    const { call } = await connect();
    const sent = await call("tell_the_makers", { text: "Export this to a spreadsheet.", refs: [{ kind: "page", ref: "https://app.example/charts" }] });
    expect(timeless(sent.text)).toBe(`Sent: "Export this to a spreadsheet."
It's with: support.

To add to it, use thread <id>.
The makers read everything, but may not answer, and nobody can say when. any_news shows it if they do.`);
    const thread = threadIn(sent.text);
    expect((await read(thread)).log).toMatchObject([{ text: "Export this to a spreadsheet.", refs: [{ kind: "page" }] }]);

    await answer(helper, thread, "Looking into it.");
    await answer(sam, thread, "It's in the menu now,\nunder Share.");
    expect(timeless((await call("any_news")).text)).toBe(`News, since the person last wrote:

Thread <id>
  <time>  They said: "Export this to a spreadsheet."
  <time>  helper (an agent): "Looking into it."
  <time>  Sam (a person): "It's in the menu now,\\nunder Share."

Give a thread to read everything in it.`);
  });

  test("add to a thread, say who has it, and show what was written meanwhile", async () => {
    const { call } = await connect();
    const thread = threadIn((await call("tell_the_makers", { text: "My chart is empty." })).text);
    await answer(sam, thread, "Fixed.");
    const added = await call("tell_the_makers", { thread, text: "Still empty.", to: ["Sam"] });
    expect(added.text).toContain("It's with: Sam.");
    expect(added.text).toContain('Sam (a person): "Fixed."');
    expect((await read(thread)).waitingOn).toEqual(["Sam"]);

    const done = await call("tell_the_makers", { thread, text: "Never mind, it works. Thanks!", to: [] });
    expect(done.text).not.toContain("may not answer");
    const rest = await call("any_news");
    expect(rest.text).toContain("No news");
    expect(rest.text).toContain("(2 more)");
    expect((await call("any_news", { thread })).text).toContain('They said: "Still empty."');
  });

  test("news comes before the rest, and only theirs is shown", async () => {
    const { call } = await connect();
    expect((await call("any_news")).text).toBe("They haven't told the makers anything yet.");
    const first = threadIn((await call("tell_the_makers", { text: "First." })).text);
    await answer(sam, first, "An answer.");
    await call("tell_the_makers", { text: "Second." });
    const { text } = await call("any_news");
    expect(text.indexOf("An answer.")).toBeLessThan(text.indexOf("Second."));

    user = randomUUID();
    const dana = await connect();
    expect((await dana.call("any_news")).text).toBe("They haven't told the makers anything yet.");
    expect((await dana.call("any_news", { thread: first })).isError).toBe(true);
    expect((await dana.call("tell_the_makers", { thread: first, text: "Mine now." })).text).toMatch(/^Not sent\./);
  });

  test("a tag that can't be says who can be tagged", async () => {
    const { call } = await connect();
    const refused = await call("tell_the_makers", { text: "Hello.", to: ["Sam"] });
    expect(refused).toMatchObject({ isError: true });
    expect(refused.text).toMatch(/^Not sent\..*support/);
  });

  test("when it can't be reached, trying again with the id keeps it once", async () => {
    const down = await (await connect({ url: "http://localhost:1" })).call("tell_the_makers", { text: "Hello." });
    expect(down).toMatchObject({ isError: true });
    expect(timeless(down.text)).toBe("This may not have been sent. The makers can't be reached.\nTo try again in a while, send exactly the same, with the same id, <id>. It's kept once.");
    const { call } = await connect();
    const id = threadIn(down.text);
    const [one, two] = [await call("tell_the_makers", { text: "Hello.", id }), await call("tell_the_makers", { text: "Hello.", id })];
    expect(threadIn(two.text)).toBe(threadIn(one.text));
  });

  test("a wrong key isn't something the agent is told about", async () => {
    const { text } = await (await connect({ key: "wrong" })).call("tell_the_makers", { text: "Hello." });
    expect(text).toBe("Not sent. Something is wrong on the app's side, and trying again won't help.");
  });

  test("a connection that may only read is offered only any_news", async () => {
    const { client } = await connect({ readOnly: true });
    expect((await client.listTools()).tools.map((t) => [t.name, t.annotations?.readOnlyHint])).toEqual([["any_news", true]]);
  });
});

test("the older MCP package works the same", async () => {
  const server = new OldServer({ name: "app", version: "1" });
  feedbackTools(server, { feedback: askUs({ url, key }), reporter: { id: user } });
  const client = new OldClient({ name: "agent", version: "1" });
  const [here, there] = OldTransport.createLinkedPair();
  await Promise.all([server.connect(there), client.connect(here)]);
  const { tools } = await client.listTools();
  expect(tools.map((t) => t.name)).toEqual(["tell_the_makers", "any_news"]);
  expect(tools[0]?.inputSchema.required).toEqual(["text", "id"]);
  const call = caller(client);
  await call("tell_the_makers", { text: "Hello." });
  expect((await call("any_news")).text).toContain('They said: "Hello."');
});

describe("a server of its own, for an app that has none", () => {
  test("answers whoever is signed in with only theirs, and refuses the rest", async () => {
    const signedIn = (request: Request) => {
      const id = request.headers.get("authorization")?.replace("Bearer ", "");
      return id ? { id } : undefined;
    };
    const app = await listen(askUsMcp({ url, key, reporter: signedIn }), 0);
    const at = new URL(`http://localhost:${String(app.port)}/mcp`);
    const as = async (id: string) => {
      const client = new Client({ name: "agent", version: "1" });
      await client.connect(new StreamableHTTPClientTransport(at, { requestInit: { headers: { authorization: `Bearer ${id}` } } }));
      return { call: caller(client), close: () => client.close() };
    };
    try {
      const [mina, dana] = [await as(randomUUID()), await as(randomUUID())];
      expect((await mina.call("tell_the_makers", { text: "Hello." })).text).toContain('Sent: "Hello."');
      expect((await mina.call("any_news")).text).toContain("Hello.");
      expect((await dana.call("any_news")).text).toBe("They haven't told the makers anything yet.");
      await Promise.all([mina.close(), dana.close()]);
      expect((await fetch(at, { method: "POST", body: "{}" })).status).toBe(401);
    } finally {
      await app.close();
    }
  });
});
