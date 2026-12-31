import { randomUUID } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import pg from "pg";
import { migrate } from "../src/migrate.ts";
import { pgliteSql } from "../src/pglite.ts";
import { poolSql, type Sql } from "../src/sql.ts";

/** Set in CI: the tests then run on this Postgres, each file in a database of its own. Otherwise on PGlite, in memory. */
export const realPostgres = process.env.TEST_DATABASE_URL;

/** A migrated database with nothing in it. */
export async function testDb(): Promise<Sql> {
  const sql = await emptyDb();
  await migrate(sql);
  return sql;
}

/** A database with no tables. */
export async function emptyDb(): Promise<Sql> {
  return realPostgres ? await ownDatabase(realPostgres) : pgliteSql(new PGlite());
}

async function ownDatabase(server: string): Promise<Sql> {
  const name = `t_${randomUUID().replaceAll("-", "")}`;
  const admin = new pg.Client(server);
  await admin.connect();
  await admin.query(`CREATE DATABASE ${name}`);
  await admin.end();
  const url = new URL(server);
  url.pathname = `/${name}`;
  return poolSql(new pg.Pool({ connectionString: url.href }));
}
