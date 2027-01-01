import { randomUUID } from "node:crypto";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { z } from "zod";
import type { Match } from "../src/actor.ts";
import { addHuman, addKey, support } from "../src/callers.ts";
import { askUs } from "../src/client.ts";
import { askUsProxy } from "../src/proxy.ts";
import { serve } from "../src/server.ts";
import { testDb } from "./db.ts";

const toAll: Match[] = [{ type: "reporter" }, ...support];
let ask: Awaited<ReturnType<typeof serve>>;
let url: string, key: string;
const sam = { authorization: `Basic ${btoa("sam:correct horse")}` };
let user: string;

beforeAll(async () => {
  const sql = await testDb();
  key = await addKey(sql, { type: "app", name: "app" });
  await addHuman(sql, { name: "sam", password: "correct horse", shows: toAll, reaches: "all" });
  ask = await serve(sql, 0);
  url = `http://localhost:${String(ask.port)}`;
}, 60_000);
afterAll(() => ask.close());
beforeEach(() => { user = randomUUID(); });

const samAnswers = async (thread: string, after: string, text: string) => {
  const done = await fetch(`${url}/threads/${thread}/log`, { method: "POST", headers: sam, body: JSON.stringify({ id: randomUUID(), after, text, view: toAll }) });
  expect(done.status).toBe(201);
};

/** Something in ask-us's place, answering as told. */
async function standIn(answer: (request: IncomingMessage, response: ServerResponse, body: string, nth: number) => void) {
  let nth = 0;
  const server = createServer((request, response) => {
    let body = "";
    request.on("data", (chunk: Buffer) => { body += chunk.toString(); });
    request.on("end", () => { nth += 1; answer(request, response, body, nth); });
  });
  await new Promise<void>((resolve) => { server.listen(0, resolve); });
  const at = server.address();
  return { url: `http://localhost:${String(typeof at === "object" ? at?.port : "")}`, times: () => nth, close: () => { server.closeAllConnections(); server.close(); } };
}

describe("the client", () => {
  const forUser = () => askUs({ url, key }).for({ id: user, name: "Mina 図", role: "team admin", ref: "https://app.example/people/u2" });

  test("sends, adds, and reads the answer", async () => {
    const mina = forUser();
    const sent = await mina.send({ id: randomUUID(), text: "My chart is empty.", refs: [{ kind: "page", ref: "https://app.example/charts/42" }] });
    if (!sent.ok) throw new Error(sent.code);
    expect(sent.value.entry).toMatchObject({ text: "My chart is empty.", actor: { type: "reporter", name: "Mina 図", role: "team admin", ref: "https://app.example/people/u2" } });
    const { thread } = sent.value;

    const more = await mina.send({ id: randomUUID(), thread, text: "Since Monday." });
    if (!more.ok) throw new Error(more.code);
    expect(more.value.thread).toBe(thread);
    expect(await mina.threads({ news: true })).toEqual({ ok: true, value: [] });

    await samAnswers(thread, more.value.entry.id, "Fixed.");
    expect(await mina.threads({ news: true })).toMatchObject({ ok: true, value: [{ id: thread, last: { text: "Fixed.", actor: { type: "human support", name: "sam" } } }] });
    const whole = await mina.thread(thread);
    expect(whole).toMatchObject({ ok: true, value: { log: [{ text: "My chart is empty." }, { text: "Since Monday." }, { text: "Fixed." }] } });
    expect(whole.ok && whole.value.log[0]?.at).toBeInstanceOf(Date);
  });

  test("sending the same id again keeps one", async () => {
    const id = randomUUID();
    const once = await forUser().send({ id, text: "My chart is empty." });
    expect(await forUser().send({ id, text: "My chart is empty." })).toEqual(once);
    expect(await forUser().threads()).toMatchObject({ value: { length: 1 } });
  });

  test("one reporter can't reach another's, and forgetting one leaves the other", async () => {
    const sent = await forUser().send({ id: randomUUID(), text: "Mine." });
    if (!sent.ok) throw new Error(sent.code);
    const other = askUs({ url, key }).for({ id: randomUUID() });
    expect(await other.thread(sent.value.thread)).toMatchObject({ ok: false, code: "not_found" });
    expect(await other.forget()).toEqual({ ok: true, value: undefined });
    expect((await forUser().thread(sent.value.thread)).ok).toBe(true);
    expect(await forUser().forget()).toEqual({ ok: true, value: undefined });
    expect(await forUser().threads()).toEqual({ ok: true, value: [] });
  });

  test("what ask-us refuses comes back as it said it, and isn't tried again", async () => {
    expect(await forUser().send({ id: randomUUID(), text: "x".repeat(4001) })).toMatchObject({ ok: false, code: "too_long" });
    const busy = await standIn((_, response) => { response.writeHead(429).end(JSON.stringify({ error: { code: "too_many", message: "20 today.", retryAt: "2030-01-01T00:00:00Z" } })); });
    expect(await askUs({ url: busy.url, key }).for({ id: user }).send({ id: randomUUID(), text: "x" })).toEqual({ ok: false, code: "too_many", message: "20 today.", retryAt: new Date("2030-01-01T00:00:00Z") });
    expect(busy.times()).toBe(1);
    busy.close();
  });

  test("a failure is tried once more, with the same id", async () => {
    const ids: string[] = [];
    const flaky = await standIn((request, response, body, nth) => {
      ids.push(z.object({ id: z.string() }).parse(JSON.parse(body)).id);
      if (nth === 1) { response.destroy(); return; }
      void fetch(`${url}${request.url ?? ""}`, { method: "POST", headers: { authorization: request.headers.authorization ?? "", "ask-us-reporter": String(request.headers["ask-us-reporter"]) }, body }).then(async (r) => { response.writeHead(r.status).end(await r.text()); });
    });
    expect((await askUs({ url: flaky.url, key }).for({ id: user }).send({ id: randomUUID(), text: "x" })).ok).toBe(true);
    expect(ids).toHaveLength(2);
    expect(ids[0]).toBe(ids[1]);
    flaky.close();
  });

  test("it never throws: ask-us is down, answers nonsense, or was given a bad address", async () => {
    const nonsense = await standIn((_, response) => { response.end("<html>"); });
    for (const bad of ["http://localhost:1", nonsense.url, "not an address"]) {
      const mina = askUs({ url: bad, key }).for({ id: user });
      for (const result of [await mina.send({ id: randomUUID(), text: "x" }), await mina.threads(), await mina.thread(randomUUID()), await mina.forget()]) expect(result).toMatchObject({ ok: false, code: "unreachable" });
    }
    nonsense.close();
  });
});

describe("the proxy", () => {
  const proxy = (more = {}) => askUsProxy({ url, key, reporter: (request) => (request.headers.get("cookie") === `session=${user}` ? { id: user, name: "Mina" } : undefined), ...more });
  const from = (method: string, path: string, body?: string, headers: Record<string, string> = {}) =>
    new Request(`https://app.example/ask-us${path}`, { method, headers: { cookie: `session=${user}`, ...(body !== undefined && { "content-type": "application/json" }), ...headers }, ...(body === undefined ? {} : { body }) });
  const entry = () => JSON.stringify({ id: randomUUID(), text: "My chart is empty." });

  test("passes on the four calls, as whoever is signed in", async () => {
    const made = await proxy()(from("POST", "/threads", entry()));
    expect(made.status).toBe(201);
    const { thread } = z.object({ thread: z.object({ id: z.string(), reporter: z.object({ name: z.string() }) }) }).parse(await made.json());
    expect(thread.reporter.name).toBe("Mina");
    expect((await proxy()(from("POST", `/threads/${thread.id}/log`, entry()))).status).toBe(201);
    expect((await proxy()(from("GET", `/threads/${thread.id}`))).status).toBe(200);
    expect(await (await proxy()(from("GET", "/threads?news=true"))).json()).toEqual({ threads: [], more: false });
    expect(await (await proxy()(from("GET", "/threads?limit=1"))).json()).toMatchObject({ threads: [{ id: thread.id }] });
  });

  test("whoever isn't signed in is refused, and ask-us isn't asked", async () => {
    const quiet = await standIn((_, response) => { response.end("{}"); });
    expect((await proxy({ url: quiet.url })(from("GET", "/threads", undefined, { cookie: "" }))).status).toBe(401);
    expect((await proxy({ url: quiet.url, reporter: () => ({ id: "" }) })(from("GET", "/threads"))).status).toBe(401);
    expect(quiet.times()).toBe(0);
    quiet.close();
  });

  test("the person's sign-in stays behind, and what they claim about who they are is dropped", async () => {
    let got: IncomingMessage["headers"] = {};
    const looks = await standIn((request, response) => { got = request.headers; response.writeHead(200, { "set-cookie": "a=b", "content-type": "application/json" }).end("{}"); });
    const response = await proxy({ url: looks.url })(from("GET", "/threads", undefined, { authorization: "Bearer theirs", "ask-us-reporter": "id=someone-else", "x-token": "secret" }));
    expect(got).toMatchObject({ authorization: `Bearer ${key}`, "ask-us-reporter": `id=${user}&name=Mina` });
    expect([got.cookie, got["x-token"], response.headers.get("set-cookie"), response.headers.get("cache-control")]).toEqual([undefined, undefined, null, "private, no-store"]);
    looks.close();
  });

  test("nothing else gets through, deleting included", async () => {
    const quiet = await standIn((_, response) => { response.end("{}"); });
    for (const [method, path] of [["DELETE", "/reporter"], ["DELETE", "/threads"], ["PUT", "/threads"], ["POST", "/health"], ["POST", "/threads/x%2F..%2Freporter/log"], ["GET", "/threads/abc"]] as const) expect((await proxy({ url: quiet.url })(from(method, path))).status).toBe(404);
    for (const path of ["/health", "/openapi.json", "/threads/../reporter"]) expect(await (await proxy({ url: quiet.url })(from("GET", path))).text()).toContain("Tell the makers");
    expect(quiet.times()).toBe(0);
    quiet.close();
  });

  test("another site can't write as the person whose browser is signed in: a form can't send JSON", async () => {
    const quiet = await standIn((_, response) => { response.end("{}"); });
    for (const type of ["text/plain", "application/x-www-form-urlencoded", "multipart/form-data; boundary=x", "text/plain; application/json", ""]) {
      const refused = await proxy({ url: quiet.url })(from("POST", "/threads", entry(), { "content-type": type }));
      expect([type, refused.status, await refused.json()]).toMatchObject([type, 415, { error: { code: "invalid" } }]);
    }
    expect(quiet.times()).toBe(0);
    quiet.close();
    expect((await proxy()(from("POST", "/threads", entry(), { "content-type": "Application/JSON; charset=utf-8" }))).status).toBe(201);
  });

  test("ask-us being down is a 502 that says so, and a body that is too large a 413", async () => {
    const down = await proxy({ url: "http://localhost:1" })(from("GET", "/threads"));
    expect([down.status, await down.json()]).toMatchObject([502, { error: { code: "unreachable" } }]);
    expect((await proxy()(from("POST", "/threads", "x".repeat(65 * 1024)))).status).toBe(413);
  });
});
