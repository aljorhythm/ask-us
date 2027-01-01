// Signing in to the page at /app, and what it is sent. The page itself is tested in page/.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, test } from "vitest";
import { z } from "zod";
import { ownApp } from "../app/app.ts";
import { signIn } from "../app/sign-in.ts";
import { standIn } from "../app/stand-in.ts";
import { built } from "../app/web.ts";
import { add } from "../src/add.ts";
import { askUs } from "../src/client.ts";
import { askUsOn } from "../src/server.ts";
import type { Sql } from "../src/sql.ts";
import { Whole } from "../src/support-reads.ts";
import { emptyDb } from "./db.ts";

const at = "https://ask-us.example";
const password = "a password for the tests";
const people = [...["mina", "sam", "kim", "eve"].map((name) => ({ id: name, name })), { id: "another sam", name: "sam" }];
const list = ["mina", "sam", "kim", "another sam"];
let sql: Sql;
let makers: ReturnType<typeof askUsOn>;
let app: ReturnType<typeof ownApp>;
let mina: ReturnType<ReturnType<typeof askUs>["for"]>;
const thread = { chart: "", export: "" };
const web = { page: "<p>the page</p>", files: new Map([["/app/assets/page.js", { type: "text/javascript", body: new TextEncoder().encode("run()") }]]) };

const post = (path: string, fields: Record<string, string>, headers: Record<string, string> = {}) =>
  new Request(`${at}${path}`, { method: "POST", headers: { origin: at, ...headers }, body: new URLSearchParams(fields) });
const sentTo = (response: Response) => new URL(response.headers.get("location") ?? "about:blank", at);
const cookieOf = (response: Response) => (response.headers.get("set-cookie") ?? "").split(";")[0] ?? "";

/** Signs in as a browser does, from the page that asks for it. Gives back the last answer. */
async function signInAs(id: string, next = "/app"): Promise<Response> {
  const agreed = await app(post("/sign-in", { next }));
  const state = sentTo(agreed).searchParams.get("state") ?? "";
  const back = await app(post("/stand-in", { state, id, password }));
  return app(new Request(sentTo(back), { headers: { cookie: cookieOf(agreed) } }));
}
const open = async (path: string, cookie = "") => {
  const response = await app(new Request(`${at}${path}`, { headers: { cookie } }));
  return { status: response.status, text: await response.text(), headers: response.headers };
};
/** What the page sends. A browser says itself where it came from, and no page can change that. */
const say = (path: string, cookie: string, body: object, origin: string | null = at) =>
  app(new Request(`${at}${path}`, { method: "POST", headers: { cookie, "content-type": "application/json", ...(origin !== null && { origin }) }, body: JSON.stringify(body) }));
const everyone = [{ type: "reporter" }, { type: "agent support" }, { type: "human support" }];
/** What Mina sees of her thread: who wrote, and what. */
const hers = async (id: string) => {
  const read = await mina.thread(id);
  if (!read.ok) throw new Error("not read");
  return read.value.log.map((e) => [e.actor.name, e.text]);
};
/** All of it, as support sees it. */
const whole = async (id: string) => {
  const answer = await makers.support({ id: "sam", name: "sam", reaches: "all" }).inside(new Request(`http://ask-us/threads/${id}`));
  return z.object({ thread: Whole }).parse(await answer.json()).thread.log;
};
async function write(as: { id: string; name: string; reaches: "all" }, path: string, body: object): Promise<void> {
  const answer = await makers.support(as).inside(new Request(`http://ask-us${path}`, { method: "POST", body: JSON.stringify({ id: randomUUID(), ...body }) }));
  expect(answer.status).toBe(201);
}

beforeAll(async () => {
  sql = await emptyDb();
  makers = askUsOn(sql);
  app = ownApp({ makers, onSupport: ["sam", "another sam"], helpers: ["kim"], web, ...(await signIn({ sql, at, provider: standIn({ at, password, people }), letIn: (id) => list.includes(id) })) });
  mina = askUs(makers).for({ id: "mina", name: "mina" });
  const send = async (text: string) => {
    const sent = await mina.send({ id: randomUUID(), text });
    if (!sent.ok) throw new Error("not sent");
    return sent.value.thread;
  };
  thread.chart = await send("My chart is empty <script>alert(1)</script>");
  thread.export = await send("Can I export?");
  await open("/app/api/threads", cookieOf(await signInAs("kim"))); // on support from now on, so she can be tagged
  await write({ id: "sam", name: "sam", reaches: "all" }, `/threads/${thread.export}/log`, { text: "Kim, can you look?", to: ["kim"] });
}, 60_000);
afterAll(() => makers.close());

test("without a sign-in there is a button to sign in, and nothing of what people wrote", async () => {
  for (const path of ["/app/api/me", "/app/api/threads", `/app/api/threads/${thread.chart}`]) expect(JSON.parse((await open(path)).text)).toEqual({ error: { code: "signed_out", message: "Sign in first." } });
  for (const path of ["/app", `/app/threads/${thread.chart}`]) {
    const { status, text, headers } = await open(path);
    expect(status).toBe(401);
    expect(text).toContain("Continue");
    expect(text).toContain(`name="next" value="${path}"`);
    expect(text).not.toContain("chart is empty");
    expect(headers.get("cache-control")).toBe("no-store");
  }
});

test("a maker signs in, and sees what waits for them, every thread, and the whole of one", async () => {
  const signedIn = await signInAs("sam", `/app/threads/${thread.chart}`);
  expect(sentTo(signedIn).href).toBe(`${at}/app/threads/${thread.chart}`);
  expect(signedIn.headers.get("set-cookie")).toMatch(/^__Host-.+; Path=\/; Secure; HttpOnly; SameSite=Lax; Max-Age=\d+$/);
  const cookie = cookieOf(signedIn);

  for (const path of ["/app", "/app?show=all", `/app/threads/${thread.chart}`]) expect(await open(path, cookie)).toMatchObject({ status: 200, text: web.page });
  expect(JSON.parse((await open("/app/api/me", cookie)).text)).toEqual({ name: "sam", signOut: true });
  const waiting = await open("/app/api/threads?waitingOn=me", cookie);
  expect(waiting.status).toBe(200);
  expect(waiting.text).toContain(thread.chart);
  expect(waiting.text).not.toContain(thread.export); // it waits on kim
  expect((await open("/app/api/threads", cookie)).text).toContain(thread.export);
  const one = await open(`/app/api/threads/${thread.export}`, cookie);
  expect(one.text).toContain("Kim, can you look?");
  expect(one.headers.get("cache-control")).toBe("no-store");
});

test("the page runs our script and no other, and its files are there for everyone", async () => {
  const { headers } = await open("/app", cookieOf(await signInAs("sam")));
  expect(headers.get("content-security-policy")).toMatch(/^default-src 'none'; script-src 'self'; style-src 'self'; .*connect-src 'self'; .*frame-ancestors 'none'/);
  const { status, text, headers: its } = await open("/app/assets/page.js");
  expect([status, text, its.get("content-type")]).toEqual([200, "run()", "text/javascript"]);
});

test("the page can ask only about threads, and write only in one", async () => {
  const cookie = cookieOf(await signInAs("sam"));
  for (const path of ["/app/api/support", "/app/api/openapi.json", "/app/api/threads/next/log", "/app/api/"]) expect((await open(path, cookie)).status).toBe(404);
  for (const path of ["/app/api/me", "/app/api/threads", `/app/api/threads/${thread.chart}`, "/app"]) expect((await say(path, cookie, { id: randomUUID(), text: "Hi." })).status).toBe(404);
});

test("a maker answers on the page, as themselves, and sent twice it's kept once", async () => {
  const cookie = cookieOf(await signInAs("sam"));
  const asked = await mina.send({ id: randomUUID(), text: "Is there a dark mode?" });
  if (!asked.ok) throw new Error("not sent");
  const { thread, entry } = asked.value;
  const answer = { id: randomUUID(), after: entry.id, text: "Yes, it follows your computer.", view: everyone };
  for (let i = 0; i < 2; i++) expect((await say(`/app/api/threads/${thread}/log`, cookie, answer)).status).toBe(201);
  expect(await hers(thread)).toEqual([["mina", "Is there a dark mode?"], ["sam", "Yes, it follows your computer."]]);

  // Someone wrote meanwhile: they have to see it first.
  const late = await say(`/app/api/threads/${thread}/log`, cookie, { ...answer, id: randomUUID() });
  expect([late.status, await late.text()]).toEqual([409, expect.stringContaining("newer_entry")]);
});

test("a maker approves on the page what an agent wrote, and then the person sees it", async () => {
  const cookie = cookieOf(await signInAs("sam"));
  const asked = await mina.send({ id: randomUUID(), text: "When is export there?" });
  if (!asked.ok) throw new Error("not sent");
  const { thread, entry } = asked.value;
  const key = /ask_us_[\w-]+/.exec(await add(sql, ["agent", "helper", "--shows", "support,reporter"], () => Promise.reject(new Error("no password is needed"))))?.[0] ?? "";
  const held = randomUUID();
  const wrote = await makers.handle(new Request(`http://ask-us/threads/${thread}/log`, { method: "POST", headers: { authorization: `Bearer ${key}` }, body: JSON.stringify({ id: held, after: entry.id, text: "By Friday.", view: everyone }) }));
  expect(wrote.status).toBe(201);
  expect(await hers(thread)).toHaveLength(1);

  expect((await say(`/app/api/threads/${thread}/log`, cookie, { id: randomUUID(), after: held, approve: held })).status).toBe(201);
  expect(await hers(thread)).toEqual([["mina", "When is export there?"], ["helper", "By Friday."]]);
});

test("nothing is written from another site, without a sign-in, or by whoever isn't on support or doesn't reach it", async () => {
  const before = await hers(thread.chart);
  const body = () => ({ id: randomUUID(), text: "Hi." });
  const path = `/app/api/threads/${thread.chart}/log`;
  const sam = cookieOf(await signInAs("sam"));
  for (const origin of ["https://evil.example", "null", null]) expect((await say(path, sam, body(), origin)).status).toBe(401);
  expect((await say(path, "", body(), at)).status).toBe(401);
  expect((await say(path, cookieOf(await signInAs("mina")), body())).status).toBe(403);
  expect((await say(path, cookieOf(await signInAs("kim")), body())).status).toBe(404);
  expect(await hers(thread.chart)).toEqual(before);
  expect(await whole(thread.chart)).toHaveLength(1);
});

test("a helper sees only the threads they're tagged in", async () => {
  const cookie = cookieOf(await signInAs("kim"));
  const all = await open("/app/api/threads", cookie);
  expect(all.text).toContain(thread.export);
  expect(all.text).not.toContain(thread.chart);
  const other = await open(`/app/api/threads/${thread.chart}`, cookie);
  expect(other.status).toBe(404);
  expect(other.text).not.toContain("chart is empty");
});

test("whoever isn't on support sees nothing, and whoever isn't let in isn't signed in", async () => {
  const cookie = cookieOf(await signInAs("mina"));
  expect((await open(`/app/api/threads/${thread.chart}`, cookie)).status).toBe(403);
  const mina = await open(`/app/threads/${thread.chart}`, cookie);
  expect(mina.status).toBe(403);
  expect(mina.text).not.toContain("chart is empty");
  const eve = await signInAs("eve");
  expect(eve.status).toBe(403);
  expect(eve.headers.get("set-cookie")).toBeNull();
});

test("whoever is taken off the list is out at once, and signing out ends the sign-in itself", async () => {
  const cookie = cookieOf(await signInAs("sam"));
  list.splice(list.indexOf("sam"), 1);
  expect((await open("/app", cookie)).status).toBe(401);
  list.push("sam");
  expect((await open("/app", cookie)).status).toBe(200);

  expect((await app(post("/sign-out", {}, { cookie, origin: "https://evil.example" }))).status).toBe(400);
  expect((await open("/app", cookie)).status).toBe(200);
  const out = await app(post("/sign-out", {}, { cookie }));
  expect(out.headers.get("set-cookie")).toContain("Max-Age=0");
  expect((await open("/app", cookie)).status).toBe(401); // a copy of the cookie is no use
});

test("nobody is signed in from another site, in another browser, or sent on to one", async () => {
  expect((await app(post("/sign-in", { next: "/app" }, { origin: "https://evil.example" }))).status).toBe(400);
  for (const next of ["https://evil.example", "//evil.example", "/app/../oauth/authorize", ""]) expect((await app(post("/sign-in", { next }))).status).toBe(400);
  const state = sentTo(await app(post("/sign-in", { next: "/app" }))).searchParams.get("state") ?? "";
  const back = sentTo(await app(post("/stand-in", { state, id: "sam", password })));
  const elsewhere = await app(new Request(back));
  expect([elsewhere.status, elsewhere.headers.get("set-cookie")]).toEqual([400, null]);
});

test("a browser's sign-in doesn't open the MCP server, which any site could then send to", async () => {
  const cookie = cookieOf(await signInAs("sam"));
  expect((await app(new Request(`${at}/mcp`, { method: "POST", headers: { cookie } }))).status).toBe(401);
});

test("a thread that isn't there, or isn't an id, is refused, and so is whoever ask-us refuses, with its reason", async () => {
  const cookie = cookieOf(await signInAs("sam"));
  for (const id of [randomUUID(), "nonsense"]) {
    const { status, text } = await open(`/app/api/threads/${id}`, cookie);
    expect(status).toBe(404);
    expect(text).toContain("There is no such thread");
  }
  const { status, text } = await open("/app/api/threads", cookieOf(await signInAs("another sam")));
  expect(status).toBe(400);
  expect(text).toContain("Someone else on support is called sam here");
});

test("a page that wasn't built stops the app when it starts", async () => {
  await expect(built(new URL("./nowhere/", import.meta.url))).rejects.toThrow("npm run build:web");
});

test("the home page leads there", async () => {
  expect((await open("/")).text).toContain('href="/app"');
});
