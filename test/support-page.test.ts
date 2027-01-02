// The page for support, as an app serves it at an address of its own, behind its own sign-in. How it looks and acts is tested in page/.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, test } from "vitest";
import { askUs } from "../src/client.ts";
import { built, pageOf } from "../src/page-files.ts";
import { askUsOn } from "../src/server.ts";
import { emptyDb } from "./db.ts";

const files = {
  html: '<html><head><script type="module" crossorigin src="./assets/page.js"></script></head><body><div id="root" data-at="/app"></div></body></html>',
  assets: new Map([["page.js", { type: "text/javascript; charset=utf-8", body: new TextEncoder().encode("run()") }]]),
};
let makers: ReturnType<typeof askUsOn>;
let thread = "";
const page = pageOf(files, { at: "/makers/inbox", app: "Charts" });
const open = (path: string, init?: RequestInit) => page(new Request(`https://charts.example${path}`, init), { name: "Sam", as: makers.support({ id: "1", name: "Sam", reaches: "all" }) });
const say = (headers: Record<string, string>) =>
  open(`/makers/inbox/api/threads/${thread}/log`, { method: "POST", headers, body: JSON.stringify({ id: randomUUID(), text: "A note." }) });

beforeAll(async () => {
  makers = askUsOn(await emptyDb());
  const sent = await askUs(makers).for({ id: "u2" }).send({ id: randomUUID(), text: "My chart is empty." });
  if (!sent.ok) throw new Error("not sent");
  thread = sent.value.thread;
}, 60_000);
afterAll(() => makers.close());

test("every address of it is under the one the app chose, its files' too", async () => {
  for (const path of ["/makers/inbox", "/makers/inbox?show=all", `/makers/inbox/threads/${thread}`]) {
    const response = await open(path);
    const html = await response.text();
    expect(response.status, path).toBe(200);
    expect(html).toContain('src="/makers/inbox/assets/page.js"');
    expect(html).toContain('data-at="/makers/inbox"');
    expect(html).not.toContain("rel=\"icon\"");
    expect(response.headers.get("content-security-policy")).toMatch(/^default-src 'none'; script-src 'self'/);
  }
  const script = await open("/makers/inbox/assets/page.js");
  expect([script.status, await script.text(), script.headers.get("content-type")]).toEqual([200, "run()", "text/javascript; charset=utf-8"]);
  expect((await open("/makers/inbox/assets/none.js")).status).toBe(404);
});

test("it's told whose app it is, and has a picture and a way to sign out where the app has them", async () => {
  expect(await (await open("/makers/inbox/api/me")).json()).toEqual({ name: "Sam", app: "Charts" });
  const more = pageOf(files, { at: "/app", app: "Charts", icon: "/favicon.svg", signOut: "/sign-out" });
  const reader = { name: "Sam", as: makers.support({ id: "1", name: "Sam", reaches: "all" }) };
  expect(await (await more(new Request("https://charts.example/app/api/me"), reader)).json()).toEqual({ name: "Sam", app: "Charts", icon: "/favicon.svg", signOut: "/sign-out" });
  expect(await (await more(new Request("https://charts.example/app"), reader)).text()).toContain('<link rel="icon" href="/favicon.svg" />');
});

test("it reads threads and writes in one, as whoever the app says it is, and does nothing else", async () => {
  expect(await (await open("/makers/inbox/api/threads?waitingOn=me")).text()).toContain("My chart is empty.");
  expect((await say({ "content-type": "application/json", "sec-fetch-site": "same-origin" })).status).toBe(201);
  expect(await (await open(`/makers/inbox/api/threads/${thread}`)).text()).toContain("A note.");
  for (const path of ["/makers/inbox/api/support", "/makers/inbox/api/threads/next/log", "/makers/inbox/api/"]) expect((await open(path)).status, path).toBe(404);
  expect((await open("/makers/inbox", { method: "POST", body: "" })).status).toBe(403);
});

test("another site can't write through someone's browser: a form can't send JSON, and a browser says where a request came from", async () => {
  const before = await (await open(`/makers/inbox/api/threads/${thread}`)).text();
  for (const headers of [{ "content-type": "text/plain" }, { "content-type": "application/x-www-form-urlencoded" }, { "content-type": "application/json", "sec-fetch-site": "cross-site" }, { "content-type": "application/json", "sec-fetch-site": "same-site" }]) expect((await say(headers)).status).toBe(403);
  expect(await (await open(`/makers/inbox/api/threads/${thread}`)).text()).toBe(before);
});

test("an address that isn't one is refused when the app starts, and so is a page that wasn't built", () => {
  for (const at of ["makers", "/", "/makers/", '/"><script>', "//evil.example", "https://charts.example/makers"]) expect(() => pageOf(files, { at, app: "Charts" }), at).toThrow("at");
  expect(() => pageOf(files, { at: "/makers", app: "Charts", icon: "https://evil.example/x.svg" })).toThrow("icon");
  expect(() => built(new URL("./nowhere/", import.meta.url))).toThrow("npm run build:web");
});
