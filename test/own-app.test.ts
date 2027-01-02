import { randomUUID } from "node:crypto";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { expect, test } from "vitest";
import { ownApp } from "../app/app.ts";
import { askUsOn } from "../src/server.ts";
import { emptyDb } from "./db.ts";

test("ask-us's own app: its docs, telling its makers, and support's tools for its makers only", async () => {
  const makers = askUsOn(await emptyDb());
  const app = ownApp({ makers, onSupport: ["sam"], helpers: ["kim"], signedIn: (request) => {
    const as = new URL(request.url).searchParams.get("as");
    return Promise.resolve(as ? { id: as, name: as } : undefined);
  } });
  const connect = async (name: string) => {
    const client = new Client({ name: "agent", version: "1" });
    await client.connect(new StreamableHTTPClientTransport(new URL(`http://app/mcp?as=${name}`), { fetch: (url, init) => app(new Request(url, init)) }));
    return client;
  };
  const [mina, sam] = [await connect("mina"), await connect("sam")];
  expect((await mina.listTools()).tools.map((t) => t.name)).toEqual(["read_docs", "tell_the_makers", "any_news"]);
  expect((await sam.listTools()).tools.map((t) => t.name)).toContain("support_approve");

  expect(JSON.stringify(await mina.callTool({ name: "read_docs", arguments: { page: "adding_it" } }))).toContain("createAskUs");
  expect(JSON.stringify(await mina.callTool({ name: "read_docs", arguments: { page: "words" } }))).toContain("It's a role");
  const read = async (args: Record<string, unknown>) => JSON.stringify(await mina.callTool({ name: "read_docs", arguments: args }));
  const design = await read({ page: "design" });
  expect(design).toContain("- Approval");
  expect(design.length).toBeLessThan(4000); // the page is over 60,000, and agents are shown only the start of an answer that long
  expect(await read({ page: "design", part: "The check" })).toContain("### The check");
  const missing = await mina.callTool({ name: "read_docs", arguments: { page: "design", part: "Refunds" } });
  expect(missing.isError).toBe(true);
  expect(JSON.stringify(missing)).toContain("- Approval");
  const kim = await connect("kim");
  expect((await kim.listTools()).tools.map((t) => t.name)).toContain("support_answer");
  await mina.callTool({ name: "tell_the_makers", arguments: { id: randomUUID(), text: "How do I limit it?" } });
  expect(JSON.stringify(await kim.callTool({ name: "support_inbox", arguments: {} }))).toContain("Nothing waits for you."); // a helper sees what they're tagged in
  expect(JSON.stringify(await sam.callTool({ name: "support_inbox", arguments: {} }))).toContain("How do I limit it?");

  expect((await app(new Request("http://app/mcp", { method: "POST" }))).status).toBe(401);
  expect(await (await app(new Request("http://app/support"))).text()).toContain("GET /threads?waitingOn=me");
  expect((await app(new Request("http://app/support/threads?waitingOn=me"))).status).toBe(401);
  await makers.close();
}, 60_000);

test("its makers' agents are given the address of its page, by the address people use, and only where it has one", async () => {
  const makers = askUsOn(await emptyDb());
  const sam = { id: "sam", name: "sam" };
  const signedIn = () => Promise.resolve(sam);
  const page = () => Promise.resolve(new Response("the page"));
  const inbox = async (more: Partial<Parameters<typeof ownApp>[0]>) => {
    const app = ownApp({ makers, onSupport: ["sam"], signedIn, mcp: "https://ask-us.example/mcp", ...more });
    const client = new Client({ name: "agent", version: "1" });
    await client.connect(new StreamableHTTPClientTransport(new URL("http://inside:3000/mcp"), { fetch: (url, init) => app(new Request(url, init)) }));
    return JSON.stringify(await client.callTool({ name: "support_inbox", arguments: {} }));
  };
  expect(await inbox({ page, browser: { signedIn } })).toContain("in a browser: https://ask-us.example/app");
  expect(await inbox({})).not.toContain("/app");
  await makers.close();
}, 60_000);
