// Postgres can't keep a null character: whoever sends one is told so, and it's never ask-us that is broken.
import { beforeAll, expect, test } from "vitest";
import { addHuman } from "../src/callers.ts";
import { handler } from "../src/http.ts";
import { testDb } from "./db.ts";

let handle: (request: Request) => Promise<Response>;
beforeAll(async () => {
  const sql = await testDb();
  await addHuman(sql, { name: "Sam", password: "correct horse", reaches: "all" });
  handle = handler(sql);
}, 60_000);
const status = async (path: string, who: string) => (await handle(new Request(`http://ask-us.test${path}`, { headers: { authorization: `Basic ${btoa(who)}` } }))).status;

test("a null in what a list is asked for is a 400", async () => {
  for (const query of ["reporter=u%00", "waitingOn=S%00", "sortBy=%00", "limit=%00"]) expect([query, await status(`/threads?${query}`, "Sam:correct horse")]).toEqual([query, 400]);
  expect(await status("/threads?reporter=u2", "Sam:correct horse")).toBe(200);
});

test("a null in a username or a password is nobody's: a 401", async () => {
  for (const who of ["Sam\0:correct horse", "\0:x", "Sam:correct horse\0"]) expect(await status("/threads", who)).toBe(401);
});
