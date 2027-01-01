import { spawnSync } from "node:child_process";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { add } from "../src/add.ts";
import { authorise } from "../src/callers.ts";
import type { Sql } from "../src/sql.ts";
import { realPostgres, testDb } from "./db.ts";

let sql: Sql;
beforeAll(async () => {
  sql = await testDb();
});
afterAll(() => sql.close());

const typed = (password: string) => () => Promise.resolve(password);
const never = () => Promise.reject(new Error("asked for a password"));

const support = [{ type: "agent support" }, { type: "human support" }];

describe("ask-us add", () => {
  test("the app and an agent get a key each", async () => {
    expect(await authorise(sql, `Bearer ${await add(sql, ["app"], never)}`)).toMatchObject({ type: "app" });
    expect(await authorise(sql, `Bearer ${await add(sql, ["agent", "helper"], never)}`)).toMatchObject({ type: "agent support", name: "helper", shows: support });
  });

  test("a human gets a password, and --shows says who they may show what they write to", async () => {
    await add(sql, ["human", "sam", "--shows", "support,reporter"], typed("correct horse"));
    const caller = await authorise(sql, `Basic ${Buffer.from("sam:correct horse").toString("base64")}`);
    expect(caller).toMatchObject({ type: "human support", shows: [...support, { type: "reporter" }] });
  });

  test("--reaches says which threads they reach: an agent all, and a human those they're tagged in, unless told otherwise", async () => {
    await add(sql, ["human", "lee"], typed("correct horse"));
    await add(sql, ["human", "ann", "--reaches", "all"], typed("correct horse"));
    const password = (name: string) => authorise(sql, `Basic ${Buffer.from(`${name}:correct horse`).toString("base64")}`);
    expect([await password("lee"), await password("ann")]).toMatchObject([{ reaches: "tagged" }, { reaches: "all" }]);
    expect(await authorise(sql, `Bearer ${await add(sql, ["agent", "first"], never)}`)).toMatchObject({ reaches: "all" });
    expect(await authorise(sql, `Bearer ${await add(sql, ["agent", "second", "--reaches", "tagged"], never)}`)).toMatchObject({ reaches: "tagged" });
  });

  test.each([
    [["agent", "helper"], /already/],
    [["agent", "x", "--reaches", "some"], /all, or tagged/],
    [["agent"], /ask-us add/],
    [["robot", "x"], /ask-us add/],
    [["agent", "x", "--shows", "everyone"], /support,reporter/],
    [["human", "a:b"], /colon/],
    [["agent", "support"], /Nobody can be named support/],
    [["human", "reporter"], /Nobody can be named reporter/],
    [["human", "me"], /Nobody can be named me/],
  ])("%j is refused, saying why", async (args, why) => {
    await expect(add(sql, args, typed("long enough"))).rejects.toThrow(why);
  });

  test("a short password is refused", async () => {
    await expect(add(sql, ["human", "kim"], typed("short"))).rejects.toThrow(/8 characters/);
  });
});

test.skipIf(!realPostgres)("the command itself, on a real Postgres", () => {
  const run = (...args: string[]) => spawnSync(process.execPath, ["src/cli.ts", ...args], { encoding: "utf8", input: "correct horse\n", env: { ...process.env, DATABASE_URL: realPostgres } });
  expect(run("add", "app").stdout).toMatch(/^ask_us_\S+\n$/);
  expect(run("add", "human", "sam").status).toBe(0);
  const again = run("add", "app");
  expect([again.status, again.stdout]).toEqual([1, ""]);
  expect(again.stderr).toMatch(/already/);
});
