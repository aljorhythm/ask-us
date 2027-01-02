import { readFile } from "node:fs/promises";
import { expect, test } from "vitest";
import { ownApp } from "../app/app.ts";
import { settings } from "../app/settings.ts";
import { askUsOn } from "../src/server.ts";
import { emptyDb } from "./db.ts";

async function shown(more: { mcp?: string; open?: boolean }, path = "/") {
  const makers = askUsOn(await emptyDb());
  const app = ownApp({ makers, onSupport: [], signedIn: () => Promise.resolve(undefined), ...more });
  const answer = await app(new Request(`http://inside:8080${path}`));
  await makers.close();
  return { answer, text: await answer.text() };
}

test("the home page says how to connect an agent, at the app's own address and not the one behind its host", async () => {
  const { answer, text } = await shown({ mcp: "https://ask-us.example/mcp" });
  expect([answer.status, answer.headers.get("content-type")]).toEqual([200, "text/html; charset=utf-8"]);
  expect(text).toContain("claude mcp add --transport http ask-us 'https://ask-us.example/mcp'");
  expect(text).not.toContain("inside:8080");
}, 60_000);

test("the home page says it isn't open to everyone, until it is", async () => {
  const closed = "It isn't open to everyone yet";
  expect((await shown({ open: false })).text).toContain(closed);
  expect((await shown({ open: true })).text).not.toContain(closed);
}, 60_000);

test("the home page follows one question from each side, and shows the page where it's approved", async () => {
  const { text } = await shown({});
  const steps = [...text.matchAll(/<h3><time>([^<]+)<\/time> ([^<]+)<\/h3>/g)].map(([, at, what]) => `${at ?? ""} ${what ?? ""}`);
  expect(steps).toEqual(["Monday 9:12 Mina asks her agent", "9:20 An agent on support answers", "11:05 Sam approves", "14:30 Mina hears back"]);
  const src = /<img src="(\/[^"]+\.png)"/.exec(text)?.[1] ?? "no picture";
  const { answer } = await shown({}, src);
  expect([answer.status, answer.headers.get("content-type")]).toEqual([200, "image/png"]);
}, 60_000);

test("it's open to everyone only when its settings say anyone", () => {
  const env = { DATABASE_URL: "postgres://x", APP_URL: "https://ask-us.example", GITHUB_CLIENT_ID: "ours", GITHUB_CLIENT_SECRET: "hush" };
  expect(settings({ ...env, ASK_US_PEOPLE: "1, 2" }).open).toBe(false);
  expect(settings({ ...env, ASK_US_PEOPLE: "anyone" }).open).toBe(true);
});

test("the home page runs no script, and its prompt to add ask-us is the README's", async () => {
  const { answer, text } = await shown({});
  expect(text).not.toContain("<script");
  expect(answer.headers.get("content-security-policy")).toContain("default-src 'none'");
  const prompt = /<pre id="prompt">([^<]+)<\/pre>/.exec(text)?.[1] ?? "no prompt";
  expect(await readFile(new URL("../README.md", import.meta.url), "utf8")).toContain(`\`\`\`text\n${prompt.trim()}\n\`\`\``);
}, 60_000);

test("any other address isn't the home page", async () => {
  expect((await shown({}, "/nothing")).answer.status).toBe(404);
}, 60_000);
