// What an agent gives a tool is parsed whole: an argument that isn't one is refused, and never left out without a word.
import { Client, InMemoryTransport } from "@modelcontextprotocol/client";
import { McpServer } from "@modelcontextprotocol/server";
import { McpServer as Before } from "@modelcontextprotocol/sdk/server/mcp.js";
import { InMemoryTransport as BeforesTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { beforeAll, expect, test } from "vitest";
import { z } from "zod";
import { askUs } from "../src/client.ts";
import { feedbackTools, supportTools } from "../src/mcp.ts";
import { askUsOn } from "../src/server.ts";
import type { Sql } from "../src/sql.ts";
import { testDb } from "./db.ts";

let sql: Sql;
const clients: { name: string; client: Client }[] = [];
beforeAll(async () => {
  sql = await testDb();
  const makers = askUsOn(sql);
  const options = { feedback: askUs(makers), reporter: { id: "u2" } };
  const as = makers.support({ id: "1", name: "Sam", reaches: "all" });
  const [server, before] = [new McpServer({ name: "app", version: "1" }), new Before({ name: "app", version: "1" })];
  feedbackTools(server, options); supportTools(server, { as });
  feedbackTools(before, options); supportTools(before, { as });
  const [one, other] = [new Client({ name: "agent", version: "1" }), new Client({ name: "agent", version: "1" })];
  const [here, there] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(there), one.connect(here)]);
  const [beforesHere, beforesThere] = BeforesTransport.createLinkedPair();
  await Promise.all([before.connect(beforesThere), other.connect(beforesHere)]);
  clients.push({ name: "server", client: one }, { name: "sdk", client: other });
}, 60_000);

const Said = z.object({ content: z.tuple([z.object({ text: z.string() })]), isError: z.boolean().optional() });
/** Told to the agent in either way: as a result that is an error, or as an error. */
const refusal = (client: Client, name: string, args: Record<string, unknown>) =>
  client.callTool({ name, arguments: args }).then(
    (said) => {
      const { content: [{ text }], isError } = Said.parse(said);
      return isError ? text : `NOT REFUSED: ${text}`;
    },
    (error: unknown) => (error instanceof Error ? error.message : ""),
  );
const id = "3f0c2a52-6f0e-4b7e-9f0a-2d1c5b8a7e11";

test.each([
  ["tell_the_makers", { id, text: "Hello.", thread_id: id }, "thread_id"], // it would have started a new thread
  ["tell_the_makers", { id, text: "Hello.", tag: ["Sam"] }, "tag"],
  ["tell_the_makers", { id, text: "Hello.", refs: [{ kind: "page", ref: "x", url: "y" }] }, "url"],
  ["tell_the_makers", { id, text: "Hello.", thread: "the last one" }, "thread"],
  ["tell_the_makers", { text: "Hello." }, "id"], // sent again after no answer, it would have been kept twice
  ["support_note", { thread: id, text: "Look." }, "id"],
  ["support_answer", { thread: id, after: id, text: "Fixed." }, "id"],
  ["support_approve", { thread: id, after: id, answer: id }, "id"],
  ["any_news", { threads: id }, "threads"], // it would have listed them all
  ["support_inbox", { id }, "id"],
  ["support_note", { id, thread: id, text: "Look.", tags: ["helper"] }, "tags"], // it would have handed it to nobody
  ["support_answer", { id, thread: id, after: id, text: "Fixed.", draft: true }, "draft"], // it would have been sent
  ["support_approve", { id, thread: id, after: id, answer: id, text: "but say Monday" }, "text"], // it would have gone out as it was
  ["support_approve", { id, thread: id, after: "the last", answer: id }, "after"],
])("%s refuses %j, and says which part", async (name, args, part) => {
  for (const { client } of clients) expect(await refusal(client, name, args)).toMatch(new RegExp(`^(?!NOT REFUSED).*\\b${part}\\b`, "s"));
  expect(await sql.query("SELECT text FROM ask_us.entries")).toEqual([]);
});
