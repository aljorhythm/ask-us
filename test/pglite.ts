import type { PGlite, Transaction } from "@electric-sql/pglite";
import type { Query, Sql } from "../src/sql.ts";

const on = (db: PGlite | Transaction): Query => ({
  query: async (text, values = []) => (await db.query(text, values)).rows,
  run: async (script) => {
    await db.exec(script);
  },
});

/** Postgres in memory, behind the same interface as a real one. For tests and trying things out. */
export function pgliteSql(db: PGlite): Sql {
  return { ...on(db), transaction: (work) => db.transaction((tx) => work(on(tx))), close: () => db.close() };
}
