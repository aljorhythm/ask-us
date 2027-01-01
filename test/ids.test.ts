// A thread's or an entry's id is a UUID wherever it comes from: what isn't one goes nowhere, whoever gives it.
import { randomUUID } from "node:crypto";
import { expect, test } from "vitest";
import { z } from "zod";
import { askUs, type Message } from "../src/client.ts";

const asked: string[] = [];
const answers: unknown[] = [];
const inside = (request: Request) => {
  asked.push(new URL(request.url).pathname);
  return Promise.resolve(Response.json(answers.shift() ?? {}));
};
const mina = askUs({ inside }).for({ id: "u2" });
/** As from JavaScript, where nothing has a type. */
const message = (json: string) => {
  const given: Message = { id: randomUUID() };
  for (const [field, value] of Object.entries(z.record(z.string(), z.unknown()).parse(JSON.parse(json)))) Reflect.set(given, field, value);
  return given;
};

test.each([
  [`{"text":"Hello.","thread":"../reporter"}`, "thread"],
  [`{"text":"Hello.","thread":""}`, "thread"],
  [`{"text":"Hello.","thread":null}`, "thread"],
  [`{"text":"Hello.","thread":12}`, "thread"],
  [`{"text":"Hello.","id":"one"}`, "id"],
  [`{"text":"Hello.","id":null}`, "id"], // it would be kept again each time it's sent
  [`{"text":"Hello.","threadId":"3f0c2a52-6f0e-4b7e-9f0a-2d1c5b8a7e11"}`, "threadId"], // it would have started a thread
])("the client sends nothing for %s, and says which part", async (json, part) => {
  const sent = await mina.send(message(json));
  expect(sent).toMatchObject({ ok: false, code: "invalid" });
  expect(sent.ok ? "" : sent.message).toMatch(new RegExp(`\\b${part}\\b`));
  expect(asked).toEqual([]);
});

test.each(["", "t1", "../reporter", `${randomUUID()}/log`])("the client reads no thread for the id %j", async (id) => {
  expect(await mina.thread(id)).toMatchObject({ ok: false, code: "invalid" });
  expect(asked).toEqual([]);
});

test("an answer whose thread has no id of its own isn't taken for one", async () => {
  const thread = { id: "latest", news: false, log: [] };
  answers.push({ thread }, { thread });
  expect(await mina.thread(randomUUID())).toMatchObject({ ok: false, code: "unreachable" });
});
