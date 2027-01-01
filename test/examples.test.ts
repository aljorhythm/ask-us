// Conversations as they go, written to docs/examples for people to read. A change in what ask-us answers fails here until
// `ask-us-examples` writes them again, so the change can be read as a diff.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, test } from "vitest";
import { z } from "zod";
import type { Match } from "../src/actor.ts";
import { addHuman, addKey, support } from "../src/callers.ts";
import { askUsProxy } from "../src/proxy.ts";
import { serve } from "../src/server.ts";
import { testDb } from "./db.ts";
import { Example, type Send } from "./example.ts";

const all: Match[] = [{ type: "reporter" }, ...support];
let ask: Awaited<ReturnType<typeof serve>>;
let toAskUs: (authorization?: string, session?: string) => Send;
let toApp: (name?: string) => Send;
let helper: string;

beforeAll(async () => {
  const sql = await testDb();
  const key = await addKey(sql, { type: "app", name: "app" });
  helper = `Bearer ${await addKey(sql, { type: "agent support", name: "helper", shows: all })}`;
  await addHuman(sql, { name: "Sam", password: "correct horse", shows: all, reaches: "all" });
  ask = await serve(sql, 0, { check: (entry) => Promise.resolve(entry.text?.includes("Friday") ? { passed: false, why: "promises a day" } : { passed: true }) });
  const url = `http://localhost:${String(ask.port)}`;
  const init = (method: string, body?: string) => ({ method, ...(body === undefined ? {} : { body }) });
  toAskUs = (authorization, session) => (method, path, body) => fetch(url + path, { ...init(method, body), headers: { ...(authorization && { authorization }), ...(session && { "ask-us-session": session }) } });
  toApp = (id) => {
    const proxy = askUsProxy({ url, key, reporter: () => (id === undefined ? undefined : { id, name: id.split(" ")[0] ?? id }) });
    return (method, path, body) => proxy(new Request(`https://app.example${path}`, { ...init(method, body), headers: body === undefined ? {} : { "content-type": "application/json" } }));
  };
}, 60_000);
afterAll(() => ask.close());

const Waiting = z.object({ threads: z.array(z.object({ id: z.string(), last: z.object({ id: z.string() }) })) });
const waiting = async () => {
  const [first] = Waiting.parse(await (await toAskUs(helper)("GET", "/threads?waitingOn=me&limit=1")).json()).threads;
  return first && { id: first.id, last: first.last.id };
};

/** Each example has a Mina of its own, so none sees another's threads. */
function example(name: string, title: string, about: string, conversation: (x: Example) => Promise<void>) {
  test(title, async () => {
    const people = { Mina: toApp(`Mina ${name}`), "Mina, signed out": toApp(), Dana: toApp(`Dana ${name}`), helper: toAskUs(helper), "helper, session one": toAskUs(helper, "one"), "helper, session two": toAskUs(helper, "two"), Sam: toAskUs(`Basic ${btoa("Sam:correct horse")}`), "Sam, mistyping": toAskUs(`Basic ${btoa("Sam:wrong")}`) };
    const x = new Example(title, about, people);
    await conversation(x);
    await expect(x.toString()).toMatchFileSnapshot(`../docs/examples/${name}.md`);
  });
}

example("1-ask-and-answer", "Mina asks, and gets an answer", "The whole way round, with nothing in between.", async (x) => {
  await x.step("Mina", "Mina's agent starts a thread", "POST /ask-us/threads", { id: "e1", text: "My chart is empty, but I logged all week.", refs: [{ kind: "page", ref: "https://app.example/charts/42" }] });
  await x.step("Mina", "She remembers something", "POST /ask-us/threads/t1/log", { id: "e2", text: "It started on Monday." });
  await x.step("helper", "The agent on support reads it", "GET /threads/t1");
  await x.step("helper", "And answers. The check passes, so it goes out", "POST /threads/t1/log", { id: "e3", after: "e2", text: "Our bug, sorry: a skipped day makes the chart draw nothing.", view: all });
  await x.step("Mina", "Mina's agent looks for news", "GET /ask-us/threads?news=true");
  await x.step("Mina", "She needs nothing more", "POST /ask-us/threads/t1/log", { id: "e4", text: "Thanks!", to: [] });
  await x.step("Mina", "It's no longer news", "GET /ask-us/threads?news=true");
  await x.sees("t1", "Mina", "Sam");
});

example("2-approved", "An answer needs approval, and a human approves it", "The app's check stops an agent's promise. Sam stands by it.", async (x) => {
  await x.step("Mina", "Mina asks", "POST /ask-us/threads", { id: "e1", text: "Can I get my data into a spreadsheet?" });
  await x.step("helper", "The agent asks Mina something, and promises a day: it needs a human's approval", "POST /threads/t1/log", { id: "e2", after: "e1", text: "It will be there by Friday. Which format do you need?", view: all, to: ["reporter"] });
  await x.step("helper", "It tells Sam why", "POST /threads/t1/log", { id: "e3", text: "Sam: is Friday right?" });
  await x.step("Mina", "Mina sees nothing of it", "GET /ask-us/threads/t1");
  await x.step("Sam", "Sam reads it, with what needs approval", "GET /threads/t1");
  await x.step("Sam", "And approves it, as it is. Now it waits on Mina, as the agent wanted", "POST /threads/t1/log", { id: "e4", after: "e3", approve: "e2" });
  await x.step("Mina", "It's Mina's news", "GET /ask-us/threads/t1");
  await x.step("Mina", "And Mina answers", "POST /ask-us/threads/t1/log", { id: "e5", text: "CSV, please." });
  await x.sees("t1", "Mina", "Sam");
});

example("3-replaced", "An answer needs approval, and a human writes their own", "Sam doesn't stand by it. The old one can't go out any more.", async (x) => {
  await x.step("Mina", "Mina asks", "POST /ask-us/threads", { id: "e1", text: "Can I get my data into a spreadsheet?" });
  await x.step("helper", "The agent promises a day, so it needs approval", "POST /threads/t1/log", { id: "e2", after: "e1", text: "It will be there by Friday.", view: all });
  await x.step("Sam", "Sam answers instead", "POST /threads/t1/log", { id: "e3", after: "e2", text: "Not today, and I have no date for it.", view: all });
  await x.step("Sam", "Later, Sam approves the old one by accident", "POST /threads/t1/log", { id: "e4", after: "e3", approve: "e2" });
  await x.sees("t1", "Mina", "Sam");
});

example("4-between-support", "Support talks it over", "What support writes to each other is theirs, unless they say otherwise.", async (x) => {
  await x.step("Mina", "Mina asks", "POST /ask-us/threads", { id: "e1", text: "Can you bring back a log I deleted?" });
  await x.step("helper", "The agent doesn't know, and asks", "POST /threads/t1/log", { id: "e2", text: "Is there a backup?", to: ["Sam"] });
  await x.step("Sam", "Sam tells the agent", "POST /threads/t1/log", { id: "e3", text: "No, there isn't.", to: ["helper"] });
  await x.step("helper", "The agent answers Mina", "POST /threads/t1/log", { id: "e4", after: "e3", text: "Sorry, deleting can't be undone.", view: all });
  await x.sees("t1", "Mina", "Sam");
});

example("5-thanks", "A thank you that needs no reply", "Mina's agent doesn't say that nothing more is needed, so support is called, and says it.", async (x) => {
  await x.step("Mina", "Mina asks", "POST /ask-us/threads", { id: "e1", text: "Where is the export?" });
  await x.step("Sam", "Sam answers", "POST /threads/t1/log", { id: "e2", after: "e1", text: "Under Settings.", view: all });
  await x.step("Mina", "She says thanks, and not who should act", "POST /ask-us/threads/t1/log", { id: "e3", text: "Found it, thanks!" });
  await x.step("helper", "The agent sees nothing is owed", "POST /threads/t1/log", { id: "e4", after: "e3", to: [] });
  await x.step("Mina", "She can always ask again", "POST /ask-us/threads/t1/log", { id: "e5", text: "Does it have my notes too?" });
  await x.sees("t1", "Mina", "Sam");
});

example("6-tagging", "Tagging who should act", "As in a group chat: tag who should act, and whoever replies has acted. ask-us controls who can be tagged.", async (x) => {
  await x.step("Mina", "Mina asks, and tags nobody: it's for support, agents and people alike", "POST /ask-us/threads", { id: "e1", text: "My chart is empty." });
  await x.step("helper", "The agent hands it to a person", "POST /threads/t1/log", { id: "e2", text: "A skipped day makes the chart draw nothing.", to: ["Sam"] });
  await x.step("Mina", "Mina can't tag Sam yet, who hasn't answered her", "POST /ask-us/threads/t1/log", { id: "e3", text: "Sam, can you look?", to: ["Sam"] });
  await x.step("Sam", "Sam answers, and needs nothing back", "POST /threads/t1/log", { id: "e4", after: "e2", text: "Fixed, try again.", view: all });
  await x.step("Mina", "Nobody has to act, and Mina has news", "GET /ask-us/threads/t1");
  await x.step("Mina", "It isn't fixed. Now she can tag Sam, and support as well", "POST /ask-us/threads/t1/log", { id: "e5", text: "Still empty.", to: ["Sam", "support"] });
  await x.step("helper", "The agent answers. That doesn't act for Sam", "POST /threads/t1/log", { id: "e6", after: "e5", text: "Reload the page once.", view: all });
  await x.step("Sam", "Sam asks Mina something, and needs an answer", "POST /threads/t1/log", { id: "e7", after: "e6", text: "Which browser is it?", view: all, to: ["reporter"] });
  await x.step("Mina", "Mina writes before reading that, and finds it in the answer", "POST /ask-us/threads/t1/log", { id: "e8", text: "Reloading did it, thanks! Can you add this to the help?", to: ["support"] });
  await x.step("helper", "The agent did it, and nothing more is needed", "POST /threads/t1/log", { id: "e9", after: "e8", text: "Added.", view: all });
  await x.sees("t1", "Mina", "Sam");
});

example("7-minas-mistakes", "What goes wrong on Mina's side", "Each answer says what to do next.", async (x) => {
  const chart = { id: "e1", text: "My chart is empty." };
  await x.step("Mina", "A thread to begin with", "POST /ask-us/threads", chart);
  await x.step("Mina", "Not sure it arrived, she sends it again: it's kept once", "POST /ask-us/threads", chart);
  await x.step("Mina", "The same id with other words", "POST /ask-us/threads", { ...chart, text: "My chart is blank." });
  await x.step("Mina", "A second thread", "POST /ask-us/threads", { id: "e2", text: "Dark mode?" });
  await x.step("Mina", "A message for the first thread goes to the second", "POST /ask-us/threads/t2/log", { id: "e3", text: "I skipped Wednesday." });
  await x.step("Mina", "Then to the first, with the same id", "POST /ask-us/threads/t1/log", { id: "e3", text: "I skipped Wednesday." });
  await x.step("Mina", "Trying to take it back", "DELETE /ask-us/threads/t2/log/e3");
  await x.step("Mina", "No id", "POST /ask-us/threads", { text: "Hi" });
  await x.step("Mina", "Nothing in it", "POST /ask-us/threads", { id: "e4", text: " " });
  await x.step("Mina", "References in the wrong shape", "POST /ask-us/threads", { id: "e4", text: "Hi", refs: ["/charts/42"] });
  await x.step("Mina", "Not JSON", "POST /ask-us/threads", "{text: Hi}");
  await x.step("Mina", "Far too long", "POST /ask-us/threads", { id: "e4", text: "a".repeat(5000) });
  await x.step("Mina", "Deciding who sees it", "POST /ask-us/threads", { id: "e4", text: "Hi", view: all });
  await x.step("Mina", "Someone who isn't there", "POST /ask-us/threads", { id: "e4", text: "Hi", to: ["bug"] });
  await x.step("Mina", "Someone else's threads", "GET /ask-us/threads?reporter=dana");
  await x.step("Dana", "Dana opens Mina's thread, as if it weren't there", "GET /ask-us/threads/t1");
  await x.step("Mina, signed out", "Not signed in, or with the wrong password", "GET /ask-us/threads");
});

example("8-supports-mistakes", "What goes wrong on support's side", "Nobody answers over something they haven't read, or lets the wrong thing out.", async (x) => {
  await x.step("Mina", "A thread to begin with", "POST /ask-us/threads", { id: "e1", text: "My chart is empty." });
  await x.step("Mina", "Mina adds to it, while Sam is writing", "POST /ask-us/threads/t1/log", { id: "e2", text: "Never mind, it's back." });
  await x.step("Sam", "Sam answers what was there before", "POST /threads/t1/log", { id: "e3", after: "e1", text: "Which chart?", view: all });
  await x.step("Sam", "Without saying what was read", "POST /threads/t1/log", { id: "e3", text: "Which chart?", view: all });
  await x.step("helper", "An agent's answer needs approval", "POST /threads/t1/log", { id: "e3", after: "e2", text: "It won't happen after Friday.", view: all });
  await x.step("helper", "It tries to approve it itself", "POST /threads/t1/log", { id: "e4", after: "e3", approve: "e3" });
  await x.step("helper", "Or to reword it", "POST /threads/t1/log", { id: "e4", after: "e3", text: "It won't happen again.", view: all });
  await x.step("Sam", "Sam approves something that didn't need it", "POST /threads/t1/log", { id: "e5", after: "e4", approve: "e2" });
  await x.step("Sam", "Calling Mina with something she can't see", "POST /threads/t1/log", { id: "e5", text: "Which chart?", to: ["reporter"] });
  await x.step("Sam", "A thread that isn't there", "GET /threads/t9");
  await x.step("Sam, mistyping", "The wrong password", "GET /threads");
  await x.sees("t1", "Mina", "Sam");
});

example("9-the-guides", "What each side is told first", "All that someone needs to begin, from the address alone.", async (x) => {
  await x.step("Mina, signed out", "At the app's address", "GET /ask-us");
  await x.step("helper", "At ask-us's own", "GET /");
  await x.step("helper", "Who there is to tag", "GET /support");
});

example("10-two-sessions", "Two sessions of one agent", "They share the agent's key, and each says which it is, so they don't do the same work.", async (x) => {
  // Whatever the examples before left waiting on the agent is answered first, so the next one is Mina's.
  for (let left = await waiting(); left; left = await waiting()) await toAskUs(`Basic ${btoa("Sam:correct horse")}`)("POST", `/threads/${left.id}/log`, JSON.stringify({ id: randomUUID(), after: left.last, text: "Done.", view: all }));
  await x.step("Mina", "Mina asks", "POST /ask-us/threads", { id: "e1", text: "My chart is empty." });
  await x.step("helper, session one", "One session takes the thread that has waited longest", "POST /threads/next");
  await x.step("helper, session two", "The other finds nothing that isn't taken", "POST /threads/next");
  await x.step("helper, session two", "And can't write in it meanwhile", "POST /threads/t1/log", { id: "e2", after: "e1", text: "Which chart?", view: all });
  await x.step("helper, session one", "The first one answers, which lets go of it", "POST /threads/t1/log", { id: "e3", after: "e1", text: "Our bug, sorry. It's fixed.", view: all });
  await x.step("Mina", "Mina sees that helper answered, and nothing of sessions", "GET /ask-us/threads/t1");
});
