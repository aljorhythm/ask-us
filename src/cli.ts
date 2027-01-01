#!/usr/bin/env node
import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";
import pg from "pg";
import { add, usage } from "./add.ts";
import { reason } from "./failure.ts";
import { migrate } from "./migrate.ts";
import { createAskUs } from "./server.ts";
import { Database, Port, setting } from "./setting.ts";
import { poolSql } from "./sql.ts";

const help = `ask-us start                                         answers on PORT (3000), once the tables are up to date
${usage}

DATABASE_URL says which Postgres database.`;

async function main([command, ...args]: string[]): Promise<void> {
  if (command !== "start" && command !== "add") {
    console.log(help);
    return;
  }
  const database = setting("DATABASE_URL", Database, process.env.DATABASE_URL);
  if (command === "start") {
    const port = setting("PORT", Port, process.env.PORT);
    const running = await createAskUs({ database }).listen(port);
    console.log(`ask-us is listening on ${String(running.port)}`);
    for (const signal of ["SIGTERM", "SIGINT"]) process.once(signal, () => void running.close());
    return;
  }
  const sql = poolSql(new pg.Pool({ connectionString: database }));
  try {
    await migrate(sql);
    console.log(await add(sql, args, askPassword));
  } finally {
    await sql.close();
  }
}

/** Typed without being shown, or the first line of what is piped in. Never an argument: those are kept in the shell's history. */
async function askPassword(): Promise<string> {
  const silent = new Writable({ write: (_chunk, _encoding, done) => { done(); } });
  const lines = createInterface({ input: process.stdin, output: silent, terminal: process.stdin.isTTY });
  process.stderr.write("Password: ");
  try {
    return await lines.question("");
  } finally {
    lines.close();
    process.stderr.write("\n");
  }
}

try {
  await main(process.argv.slice(2));
} catch (error) {
  console.error(reason(error));
  process.exitCode = 1;
}
