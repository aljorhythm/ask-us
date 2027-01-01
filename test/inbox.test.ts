// The pages where someone on support reads the threads, in a browser.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, test } from "vitest";
import { z } from "zod";
import { ownApp } from "../app/app.ts";
import { signIn } from "../app/sign-in.ts";
import { standIn } from "../app/stand-in.ts";
import { askUs } from "../src/client.ts";
import { askUsOn } from "../src/server.ts";
import type { Sql } from "../src/sql.ts";
import { emptyDb } from "./db.ts";

const at = "https://ask-us.example";
const password = "a password for the tests";
const people = [...["mina", "sam", "kim", "eve"].map((name) => ({ id: name, name })), { id: "another sam", name: "sam" }];
const list = ["mina", "sam", "kim", "another sam"];
let sql: Sql;
let makers: ReturnType<typeof askUsOn>;
let app: ReturnType<typeof ownApp>;
const thread = { chart: "", export: "" };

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
async function write(as: { id: string; name: string; reaches: "all" }, path: string, body: object): Promise<void> {
  const answer = await makers.support(as).inside(new Request(`http://ask-us${path}`, { method: "POST", body: JSON.stringify({ id: randomUUID(), ...body }) }));
  expect(answer.status).toBe(201);
}

beforeAll(async () => {
  sql = await emptyDb();
  makers = askUsOn(sql);
  app = ownApp({ makers, onSupport: ["sam", "another sam"], helpers: ["kim"], ...(await signIn({ sql, at, provider: standIn({ at, password, people }), letIn: (id) => list.includes(id) })) });
  const feedback = askUs(makers).for({ id: "mina", name: "mina" });
  const send = async (text: string) => {
    const sent = await feedback.send({ text });
    if (!sent.ok) throw new Error("not sent");
    return sent.value.thread;
  };
  thread.chart = await send("My chart is empty <script>alert(1)</script>");
  thread.export = await send("Can I export?");
  await app(new Request(`${at}/app`, { headers: { cookie: cookieOf(await signInAs("kim")) } })); // on support from now on, so she can be tagged
  await write({ id: "sam", name: "sam", reaches: "all" }, `/threads/${thread.export}/log`, { text: "Kim, can you look?", to: ["kim"] });
}, 60_000);
afterAll(() => makers.close());

test("without a sign-in there is a button to sign in, and nothing of what people wrote", async () => {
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

  const waiting = await open("/app", cookie);
  expect(waiting.status).toBe(200);
  expect(waiting.text).toContain(`href="/app/threads/${thread.chart}"`);
  expect(waiting.text).not.toContain(thread.export); // it waits on kim
  const all = await open("/app?show=all", cookie);
  expect(all.text).toContain(thread.chart);
  expect(all.text).toContain(thread.export);
  expect(all.text).toContain("Waits on kim");

  const one = await open(`/app/threads/${thread.export}`, cookie);
  expect(one.text).toContain("Can I export?");
  expect(one.text).toContain("Kim, can you look?");
  expect(one.text).toContain("Support only");
});

test("what people wrote is shown as they wrote it, and runs nothing", async () => {
  const cookie = cookieOf(await signInAs("sam"));
  for (const path of ["/app", `/app/threads/${thread.chart}`]) {
    const { text, headers } = await open(path, cookie);
    expect(text).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
    expect(text).not.toContain("<script");
    expect(headers.get("content-security-policy")).toContain("default-src 'none'");
  }
});

test("an answer that waits for approval says so, and why", async () => {
  const { add } = await import("../src/add.ts");
  const key = (await add(sql, ["agent", "helper", "--shows", "support,reporter"], () => Promise.reject(new Error("no password")))).match(/ask_us_[\w-]+/)?.[0] ?? "";
  const call = (path: string, init: RequestInit = {}) => makers.handle(new Request(`http://ask-us${path}`, { ...init, headers: { authorization: `Bearer ${key}` } }));
  const read = z.object({ thread: z.object({ log: z.array(z.object({ id: z.uuid() })) }) }).parse(await (await call(`/threads/${thread.chart}`)).json());
  const answer = { id: randomUUID(), after: read.thread.log.at(-1)?.id, text: "Fixed by Friday.", view: [{ type: "reporter" }, { type: "agent support" }, { type: "human support" }] };
  expect((await call(`/threads/${thread.chart}/log`, { method: "POST", body: JSON.stringify(answer) })).status).toBe(201);

  const cookie = cookieOf(await signInAs("sam"));
  expect((await open("/app", cookie)).text).toContain("Needs your approval");
  const one = await open(`/app/threads/${thread.chart}`, cookie);
  expect(one.text).toContain("Fixed by Friday.");
  expect(one.text).not.toContain("Waits on human"); // it's said already
  expect(one.text).toContain("Not sent. It waits for approval: there is no check");
});

test("a helper sees only the threads they're tagged in", async () => {
  const cookie = cookieOf(await signInAs("kim"));
  const all = await open("/app?show=all", cookie);
  expect(all.text).toContain(thread.export);
  expect(all.text).not.toContain(thread.chart);
  const other = await open(`/app/threads/${thread.chart}`, cookie);
  expect(other.status).toBe(404);
  expect(other.text).not.toContain("chart is empty");
});

test("whoever isn't on support sees nothing, and whoever isn't let in isn't signed in", async () => {
  const mina = await open(`/app/threads/${thread.chart}`, cookieOf(await signInAs("mina")));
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

test("a thread that isn't there, or isn't an id, says so on a page", async () => {
  const cookie = cookieOf(await signInAs("sam"));
  for (const id of [randomUUID(), "nonsense"]) {
    const { status, text } = await open(`/app/threads/${id}`, cookie);
    expect([status, text.includes("There is no such thread")]).toEqual([404, true]);
  }
});

test("when ask-us refuses, the page says why", async () => {
  const { status, text } = await open("/app", cookieOf(await signInAs("another sam")));
  expect(status).toBe(400);
  expect(text).toContain("Someone else on support is called sam here");
});

test("the home page leads there", async () => {
  expect((await open("/")).text).toContain('href="/app"');
});
