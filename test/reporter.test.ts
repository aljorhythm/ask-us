// Who a call is for is the app's to say, and an app in plain JavaScript can say anything: it's parsed wherever it comes in.
import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, test, vi } from "vitest";
import { z } from "zod";
import { askUs } from "../src/client.ts";
import { askUsMcp } from "../src/mcp.ts";
import { askUsProxy } from "../src/proxy.ts";
import type { Reporter } from "../src/reach.ts";
import { askUsOn } from "../src/server.ts";
import type { Sql } from "../src/sql.ts";
import { testDb } from "./db.ts";

let sql: Sql;
beforeAll(async () => {
  sql = await testDb();
}, 60_000);

/** As it comes from JavaScript, where nothing has a type. */
const fromJavaScript = (json: string): Reporter => {
  const given: Reporter = { id: "" };
  Reflect.deleteProperty(given, "id");
  for (const [field, value] of Object.entries(z.record(z.string(), z.unknown()).parse(JSON.parse(json)))) Reflect.set(given, field, value);
  return given;
};
const nobody = [`{}`, `{"id":null}`, `{"id":""}`, `{"id":"  "}`, `{"id":{"is":"u2"}}`, `{"id":"u2\\u0000"}`, `{"id":"u2\\ud800"}`, `{"id":"u2","name":null}`];

describe("someone the app doesn't say who they are", () => {
  test.each(nobody)("nothing is sent or read for %s, and the app is told which part is wrong", async (who) => {
    const theirs = askUs(askUsOn(sql)).for(fromJavaScript(who));
    for (const tried of [await theirs.send({ id: randomUUID(), text: "Only mine." }), await theirs.threads(), await theirs.forget()]) {
      expect(tried).toMatchObject({ ok: false, code: "invalid" });
      expect(tried).toHaveProperty("message", expect.stringContaining(who.includes("name") ? "name: " : "id: "));
    }
    await askUsOn(sql).inside(new Request("http://ask-us/health")); // the tables, if nothing made them
    expect(await sql.query("SELECT id FROM ask_us.threads")).toEqual([]);
  });

  test.each(nobody)("the proxy and the MCP server refuse %s, and the app's log says why", async (who) => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const options = { inside: askUsOn(sql).inside, reporter: () => fromJavaScript(who) };
    expect((await askUsProxy(options)(new Request("https://app.example/ask-us/threads"))).status).toBe(401);
    expect((await askUsMcp(options)(new Request("https://app.example/mcp", { method: "POST", body: "{}" }))).status).toBe(401);
    expect(logged).toHaveBeenCalledTimes(2);
    logged.mockRestore();
  });

  test("someone who isn't signed in is refused, and there is nothing to log", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const options = { inside: askUsOn(sql).inside, reporter: () => undefined };
    expect((await askUsProxy(options)(new Request("https://app.example/ask-us/threads"))).status).toBe(401);
    expect((await askUsMcp(options)(new Request("https://app.example/mcp", { method: "POST", body: "{}" }))).status).toBe(401);
    expect(logged).not.toHaveBeenCalled();
    logged.mockRestore();
  });

  test("the API refuses them too, for an app that calls it without the client", async () => {
    for (const header of ["id=", "id=+", "name=Mina", "id=u2%00"]) {
      const response = await askUsOn(sql).inside(new Request("http://ask-us/threads", { headers: { "ask-us-reporter": header } }));
      expect([header, response.status]).toEqual([header, 400]);
    }
  });
});

test("someone with an id and nothing else is enough, and an empty name is no name", async () => {
  const sent = await askUs(askUsOn(sql)).for({ id: "u2", name: "" }).send({ id: randomUUID(), text: "Hello." });
  expect(sent).toMatchObject({ ok: true, value: { entry: { actor: { identity: { id: "u2" } } } } });
});
