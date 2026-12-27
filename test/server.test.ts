import { randomUUID } from "node:crypto";
import { request } from "node:http";
import { afterAll, beforeAll, expect, test } from "vitest";
import { addKey } from "../src/callers.ts";
import { serve } from "../src/server.ts";
import { testDb } from "./db.ts";

let ask: Awaited<ReturnType<typeof serve>>;
let app: string;

beforeAll(async () => {
  const sql = await testDb();
  app = await addKey(sql, { type: "app", name: "app" });
  ask = await serve(sql, 0);
});
afterAll(() => ask.close());

const url = (path: string) => `http://localhost:${String(ask.port)}${path}`;
const headers = () => ({ authorization: `Bearer ${app}`, "ask-us-reporter": "id=u2&name=Mina" });

/** The status for a request fetch would tidy up or refuse to send. */
const raw = (method: string, path: string) =>
  new Promise<number | undefined>((resolve, reject) => {
    request({ port: ask.port, method, path }, (response) => {
      response.resume();
      resolve(response.statusCode);
    })
      .on("error", reject)
      .end();
  });

test("answers over HTTP", async () => {
  expect((await fetch(url("/health"))).status).toBe(200);
  const kept = await fetch(url("/threads"), { method: "POST", headers: headers(), body: JSON.stringify({ id: randomUUID(), text: "My chart is empty – 図" }) });
  expect(kept.status).toBe(201);
  expect(await (await fetch(url("/threads"), { headers: headers() })).json()).toMatchObject({ threads: [{ first: { text: "My chart is empty – 図" } }] });
});

test("a delete answers with nothing", async () => {
  const gone = await fetch(url("/reporter"), { method: "DELETE", headers: headers() });
  expect([gone.status, await gone.text()]).toEqual([204, ""]);
});

test("a request that makes no sense is refused, and it carries on", async () => {
  expect(await raw("GET", "//")).toBe(401);
  expect(await raw("GET", "http://[")).toBe(401);
  expect(await raw("TRACE", "/threads")).toBe(400);
  expect((await fetch(url("/health"))).status).toBe(200);
});

test("a body that is too large is refused without reading it all", async () => {
  const large = await fetch(url("/threads"), { method: "POST", headers: headers(), body: "x".repeat(65 * 1024) });
  expect(large.status).toBe(413);
});
