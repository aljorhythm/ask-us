import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { expect, test } from "vitest";
import { ownApp } from "../app/app.ts";
import { askUsOn } from "../src/server.ts";
import { emptyDb } from "./db.ts";

test("ask-us's own app: its docs, telling its makers, and support's tools for its makers only", async () => {
  const makers = askUsOn(await emptyDb());
  const app = ownApp({ makers, onSupport: ["sam"], signedIn: (request) => {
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
  await mina.callTool({ name: "tell_the_makers", arguments: { text: "How do I limit it?" } });
  expect(JSON.stringify(await sam.callTool({ name: "support_inbox", arguments: {} }))).toContain("How do I limit it?");

  expect((await app(new Request("http://app/mcp", { method: "POST" }))).status).toBe(401);
  expect(await (await app(new Request("http://app/support"))).text()).toContain("GET /threads?waitingOn=me");
  expect((await app(new Request("http://app/support/threads?waitingOn=me"))).status).toBe(401);
  await makers.close();
}, 60_000);
