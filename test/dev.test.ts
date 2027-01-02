import { randomUUID } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { expect, test } from "vitest";
import { z } from "zod";
import { askUs } from "../src/client.ts";
import { devAskUs, noPromises } from "../src/dev.ts";

test("an ask-us to try, with support's side on a path of the app's", async () => {
  const dev = await devAskUs(new PGlite(), { at: "/ask-us-support" });
  try {
    const mina = askUs(dev).for({ id: "u2", name: "Mina" });
    const sent = await mina.send({ id: randomUUID(), text: "My chart is empty." });
    if (!sent.ok) throw new Error(sent.code);

    const at = "https://app.example/ask-us-support";
    const page = await (await dev.page(new Request(at))).text();
    expect(page).toContain(`${at}/threads?waitingOn=me`);
    const helper = /Bearer \S+/.exec(page)?.[0] ?? "";
    const sam = `Basic ${btoa(/sam:\S+/.exec(page)?.[0] ?? "")}`;
    const as = (authorization: string, path: string, body?: object) => dev.page(new Request(at + path, { headers: { authorization }, ...(body && { method: "POST", body: JSON.stringify(body) }) }));
    expect(await (await as(sam, "/guide")).text()).toContain("GET /threads?waitingOn=me");
    expect(await (await as(sam, "/threads?waitingOn=me")).text()).toContain("My chart is empty.");
    expect((await as("Bearer wrong", "/threads")).status).toBe(401);

    const view = [{ type: "reporter" }, { type: "agent support" }, { type: "human support" }];
    const answer = await as(helper, `/threads/${sent.value.thread}/log`, { id: randomUUID(), after: sent.value.entry.id, text: "Fixed by Friday.", view });
    const { entry } = z.object({ entry: z.object({ id: z.string(), approval: z.object({ neededFrom: z.string() }) }) }).parse(await answer.json());
    expect(await mina.threads({ news: true })).toEqual({ ok: true, value: [] });
    expect((await as(sam, `/threads/${sent.value.thread}/log`, { id: randomUUID(), after: entry.id, approve: entry.id })).status).toBe(201);
    expect(await mina.threads({ news: true })).toMatchObject({ value: [{ last: { text: "Fixed by Friday." } }] });
  } finally {
    await dev.close();
  }
}, 60_000);

test.each([
  ["It will be there by Friday.", false],
  ["It's being built now, and it is planned for Friday.", false],
  ["It should be there by the end of January.", false],
  ["We hope to have it in March.", false],
  ["Expect it early next year.", false],
  ["It will be out this week.", false],
  ["It takes a couple of days: look again in a couple of days.", false],
  ["That plan is $5 a month.", false],
  ["It can't do that today, and I can't say when it will.", true],
  ["You may find it in Settings, at the end of the list.", true],
  ["You can choose one week, or look for a month in the list.", true],
])("%s passes: %s", async (text, passed) => {
  const held = await noPromises({ id: randomUUID(), text, actor: { type: "agent support", name: "helper", identity: { provider: "ask-us", id: "helper" } } }, { id: randomUUID(), reporter: { type: "reporter", identity: { provider: "app", id: "u2" } }, log: [] });
  expect(held.passed).toBe(passed);
});
