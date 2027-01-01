// What the environment and an app's own code set: parsed once, when it starts, so a wrong one stops it there and says which it is.
import { spawnSync } from "node:child_process";
import { expect, test } from "vitest";
import { z } from "zod";
import { settings } from "../app/settings.ts";
import { createAskUs } from "../src/server.ts";

const env = { DATABASE_URL: "postgres://x", APP_URL: "https://ask-us.example", GITHUB_CLIENT_ID: "ours", GITHUB_CLIENT_SECRET: "hush" };
const wrongPorts = ["", "abc", "80x", "-1", "1.5", "65536", "0x50", " 80"];

test.each(wrongPorts)("a port that isn't one stops the hosted app, and isn't taken for another: %j", (PORT) => {
  expect(() => settings({ ...env, PORT })).toThrow("PORT");
});
test("a port is a number, and 3000 when it isn't set", () => {
  expect([settings({ ...env, PORT: "8080" }).port, settings(env).port]).toEqual([8080, 3000]);
});

const start = (more: Record<string, string>) => {
  const { stderr, status } = spawnSync(process.execPath, ["src/cli.ts", "start"], { encoding: "utf8", timeout: 20_000, env: { PATH: process.env.PATH, ...more } });
  return { stderr, status };
};
test("ask-us start says which setting is wrong, before it does anything", () => {
  const database = "postgres://someone:hush@localhost:1/none";
  const port = start({ DATABASE_URL: database, PORT: "abc" });
  expect(port).toEqual({ status: 1, stderr: "PORT: it has to be a number from 0 to 65535.\n" });
  for (const more of [{}, { DATABASE_URL: "" }, { DATABASE_URL: " " }]) expect(start(more)).toEqual({ status: 1, stderr: "DATABASE_URL: set it to the Postgres database ask-us keeps its threads in.\n" });
}, 60_000);

test.each(["{}", `{"database":""}`, `{"database":null}`])("an app without its database's address is told so when it starts, and not sent to whichever Postgres is near: %s", (given) => {
  const options = { database: "" };
  Reflect.deleteProperty(options, "database");
  for (const [field, value] of Object.entries(z.record(z.string(), z.unknown()).parse(JSON.parse(given)))) Reflect.set(options, field, value); // as from JavaScript
  expect(() => createAskUs(options)).toThrow("database: ");
});

test("what was wrong with a secret is said, and never the secret", () => {
  expect(() => createAskUs({ database: "postgres://x", masterKey: "hush hush" })).toThrow(/^masterKey: (?!.*hush)/);
});
