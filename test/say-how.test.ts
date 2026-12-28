import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, test } from "vitest";
import { z } from "zod";
import { addHuman, addKey, support } from "../src/callers.ts";
import { handler } from "../src/http.ts";
import { askUsProxy } from "../src/proxy.ts";
import { testDb } from "./db.ts";

const Refused = z.object({ error: z.object({ code: z.string(), message: z.string() }) });
const One = z.object({ thread: z.looseObject({ id: z.string(), news: z.boolean().optional() }) });
const List = z.object({ threads: z.array(z.looseObject({ news: z.boolean().optional() })) });

let handle: (request: Request) => Promise<Response>;
let mina: Record<string, string>;
const sam = { authorization: `Basic ${btoa("sam:correct horse")}` };

beforeAll(async () => {
  const sql = await testDb();
  handle = handler(sql);
  mina = { authorization: `Bearer ${await addKey(sql, { type: "app", name: "app" })}`, "ask-us-reporter": "id=u2&name=Mina" };
  await addHuman(sql, { name: "sam", password: "correct horse", shows: [...support, { type: "reporter" }] });
}, 60_000);

const ask = (headers: Record<string, string>, method: string, path: string, body?: string) => handle(new Request(`http://ask-us.test${path}`, { method, headers, ...(body === undefined ? {} : { body }) }));
const send = (headers: Record<string, string>, path: string, entry: object) => ask(headers, "POST", path, JSON.stringify({ id: randomUUID(), ...entry }));
const why = async (response: Response) => {
  const { error } = Refused.parse(await response.json());
  return [response.status, error.code, error.message];
};

describe("the app's address says how to use it", () => {
  const proxy = askUsProxy({ url: "http://localhost:1", key: "k", reporter: () => undefined });
  const at = (method: string, path: string) => proxy(new Request(`https://app.example${path}`, { method }));

  test.each(["/ask-us", "/ask-us/"])("GET %s, with every call at the address it was asked at", async (path) => {
    const guide = await at("GET", path);
    expect([guide.status, guide.headers.get("content-type")]).toEqual([200, "text/plain; charset=utf-8"]);
    const text = await guide.text();
    for (const call of ["POST /ask-us/threads\n", "POST /ask-us/threads/{id}/log\n", "GET /ask-us/threads\n", "GET /ask-us/threads/{id}\n"]) expect(text).toContain(call);
  });

  test("a call that isn't there says which are", async () => {
    expect(await why(await at("POST", `/ask-us/threads/${randomUUID()}`))).toEqual([404, "not_found", "There is no such call. GET /ask-us says which there are."]);
    expect(await why(await at("DELETE", "/ask-us/reporter"))).toEqual([404, "not_found", expect.any(String)]);
  });

  test("a sign-in that isn't right may be missing or wrong", async () => {
    expect(await why(await at("GET", "/ask-us/threads"))).toEqual([401, "unknown_caller", "Sign in to the app, or check the sign-in you sent."]);
  });
});

test("ask-us's own address says how support uses it", async () => {
  const guide = await ask({}, "GET", "/");
  const text = await guide.text();
  for (const part of ["GET /threads?expectedActor=me", "POST /threads/{id}/log", "/openapi.json"]) expect(text).toContain(part);
});

test("a thread that isn't there gets one answer, whatever was asked for", async () => {
  for (const [who, id] of [[mina, "123"], [mina, randomUUID()], [sam, "123"], [sam, randomUUID()]] as const) expect(await why(await ask(who, "GET", `/threads/${id}`))).toEqual([404, "not_found", "There is no such thread."]);
  const proxy = askUsProxy({ url: "http://localhost:1", key: "k", reporter: () => ({ id: "u2" }) });
  expect(await why(await proxy(new Request("https://app.example/ask-us/threads/123")))).toEqual([404, "not_found", "There is no such thread."]);
});

test("a blank message is refused, to start with or to add", async () => {
  const { thread } = One.parse(await (await send(mina, "/threads", { text: "My chart is empty." })).json());
  for (const path of ["/threads", `/threads/${thread.id}/log`]) expect(await why(await send(mina, path, { text: " \n\t" }))).toEqual([400, "invalid", "text: it's blank"]);
});

test("a reporter is told only of what they can send, in words for them", async () => {
  expect(await why(await send(mina, "/threads", {}))).toEqual([400, "invalid", "Say something: send text, or refs or data."]);
  expect(await why(await ask(mina, "POST", "/threads", "{}"))).toEqual([400, "invalid", "id: make up a new UUID for each message"]);
  for (const field of [{ view: [{ type: "reporter" }] }, { release: randomUUID() }, { expectedActors: [] }, { after: randomUUID() }]) {
    const [status, , message] = await why(await send(mina, "/threads", { text: "x", ...field }));
    expect([status, message]).toEqual([400, expect.stringContaining(Object.keys(field)[0] ?? "")]);
  }
});

test("a reporter is told whether there is news, and never who is expected", async () => {
  const id = randomUUID();
  const { thread } = One.parse(await (await ask(mina, "POST", "/threads", JSON.stringify({ id, text: "Export?" }))).json());
  expect(thread).toMatchObject({ news: false });
  await send(sam, `/threads/${thread.id}/log`, { after: id, text: "Not yet.", view: [{ type: "reporter" }, ...support] });
  const read = One.parse(await (await ask(mina, "GET", `/threads/${thread.id}`)).json()).thread;
  const [listed] = List.parse(await (await ask(mina, "GET", "/threads?expectedActor=me")).json()).threads;
  expect([read.news, listed?.news]).toEqual([true, true]);
  for (const seen of [thread, read, listed]) expect(seen).not.toHaveProperty("expectedActors");
  const theirs = One.parse(await (await ask(sam, "GET", `/threads/${thread.id}`)).json()).thread;
  expect(theirs).toMatchObject({ expectedActors: [{ type: "reporter" }] });
  expect(theirs).not.toHaveProperty("news");
});
