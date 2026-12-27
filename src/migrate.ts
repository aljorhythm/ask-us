import { readdir, readFile } from "node:fs/promises";
import type { Sql } from "./sql.ts";
import { z } from "zod";

const folder = new URL("./migrations/", import.meta.url);

/** Brings the tables up to date. Running it again changes nothing, and two at once wait for each other. */
export async function migrate(sql: Sql): Promise<void> {
  await sql.transaction(async (tx) => {
    await tx.query("SELECT pg_advisory_xact_lock(hashtext('ask_us migrations'))");
    await tx.run("CREATE SCHEMA IF NOT EXISTS ask_us; CREATE TABLE IF NOT EXISTS ask_us.migrations (name text PRIMARY KEY, at timestamptz NOT NULL DEFAULT now())");
    const done = new Set(z.array(z.object({ name: z.string() })).parse(await tx.query("SELECT name FROM ask_us.migrations")).map((row) => row.name));
    for (const name of (await readdir(folder)).filter((file) => file.endsWith(".sql")).sort()) {
      if (done.has(name)) continue;
      await tx.run(await readFile(new URL(name, folder), "utf8"));
      await tx.query("INSERT INTO ask_us.migrations (name) VALUES ($1)", [name]);
    }
  });
}
