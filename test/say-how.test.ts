import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, test } from "vitest";
import { z } from "zod";
import { addHuman, addKey, support } from "../src/callers.ts";
import { handler } from "../src/http.ts";
import { askUsProxy } from "../src/proxy.ts";
import { testDb } from "./db.ts";

const Refused = z.object({ error: z.object({ code: z.string(), message: z.string() }) });
const One = z.object({ thread: z.looseObject({ id: z.string(), news: z.boolean().optional() }) });
const List = z.object({ more: z.boolean(), threads: z.array(z.looseObject({ news: z.boolean().optional() })) });

let handle: (request: Request) => Promise<Response>;
let mina: Record<string, string>;
const sam = { authorization: `Basic ${btoa("sam:correct horse")}` };

beforeAll(async () => {
  const sql = await testDb();
  handle = handler(sql);
  mina = { authorization: `Bearer ${await addKey(sql, { type: "app", name: "app" })}`, "ask-us-reporter": "id=u2&name=Mina" };
  await addHuman(sql, { name: "sam", password: "correct horse", shows: [...support, { type: "reporter" }], reaches: "all" });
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
    for (const part of ["Send exactly the same again", "can't be changed or deleted", "read the thread for what came between", "If you want a person", "add their name", '"support"] for both', "you may not have seen it yet"]) expect(text).toContain(part);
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
  for (const part of ["GET /threads?waitingOn=me", "\"needsApproval\"", "waitingOn=reporter", "GET /threads?reporter=", "asks for a person", "tag them", "GET /support", "never does for a human", "approval.why", "POST /threads/{id}/log", "/openapi.json"]) expect(text).toContain(part);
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
  for (const field of [{ view: [{ type: "reporter" }] }, { approve: randomUUID() }, { after: randomUUID() }]) {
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
  const [listed] = List.parse(await (await ask(mina, "GET", "/threads?news=true")).json()).threads;
  expect([read.news, listed?.news]).toEqual([true, true]);
  for (const seen of [thread, read, listed]) expect(seen).not.toHaveProperty("waitingOn");
  const theirs = One.parse(await (await ask(sam, "GET", `/threads/${thread.id}`)).json()).thread;
  expect(theirs).toMatchObject({ waitingOn: [] });
  expect(theirs).not.toHaveProperty("news");
});

test("sent again but not quite the same, they learn that the first was kept, and make no second", async () => {
  const first = { id: randomUUID(), text: "My chart is empty.", refs: [{ kind: "page", ref: "/chart" }] };
  await send(mina, "/threads", first);
  const kept = [409, "id_reused", "A message with this id was kept already, and this one differs, so nothing changed. If it says the same, there is nothing more to do. To say something else, or to tag someone, make a new id."];
  expect(await why(await send(mina, "/threads", { id: first.id, text: first.text }))).toEqual(kept);
  const other = { ...mina, "ask-us-reporter": "id=u3" };
  expect(await why(await send(other, "/threads", first))).toEqual([409, "id_reused", "This id was used for something else. Make a new one."]);
});

test("refs in the wrong shape are answered with the right one", async () => {
  const shape = [400, "invalid", 'refs: send a list, each like {"kind": "page", "ref": "https://..."}'];
  for (const refs of [["/chart"], "/chart", [{}], [{ kind: "page", ref: "/chart", note: "x" }]]) expect(await why(await send(mina, "/threads", { text: "x", refs }))).toEqual(shape);
});

test("a reporter can't ask for someone's threads by name, and isn't told that support can", async () => {
  const [status, , message] = await why(await ask(mina, "GET", "/threads?reporter=u3"));
  expect([status, message]).toEqual([400, "Use news=true, limit (1 to 100) and sortBy (earliestLastLog or latestLastLog)."]);
  expect((await ask(sam, "GET", "/threads?reporter=u3")).status).toBe(200);
});

test("a list says when there are more than it holds", async () => {
  const dana = { ...mina, "ask-us-reporter": "id=dana" };
  for (const text of ["One", "Two"]) await send(dana, "/threads", { text });
  const list = async (who: Record<string, string>, query: string) => {
    const { threads, more } = List.parse(await (await ask(who, "GET", `/threads?${query}`)).json());
    return [threads.length, more];
  };
  expect(await list(dana, "limit=1")).toEqual([1, true]);
  expect(await list(dana, "limit=2")).toEqual([2, false]);
  expect(await list(dana, "")).toEqual([2, false]);
  expect(await list(sam, "reporter=dana&limit=1")).toEqual([1, true]);
});

test("a message kept in one thread and sent to another says where it is, and that it isn't here", async () => {
  const start = async (text: string) => One.parse(await (await send(mina, "/threads", { text })).json()).thread.id;
  const one = await start("My chart is empty."), other = await start("Export?");
  const message = { id: randomUUID(), text: "I skipped Wednesday." };
  await send(mina, `/threads/${one}/log`, message);
  const elsewhere = [409, "id_reused", `A message with this id was kept in another thread, ${one}, and not here. To say it here too, make a new id.`];
  expect(await why(await send(mina, `/threads/${other}/log`, message))).toEqual(elsewhere);
  expect(await why(await send(mina, "/threads", message))).toEqual(elsewhere);
  expect((await why(await send(mina, `/threads/${one}/log`, { ...message, text: "I didn't." })))[2]).toContain("this one differs");
});
