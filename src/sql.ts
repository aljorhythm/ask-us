import type pg from "pg";

/** Rows come back unknown: whoever asks parses them. */
export type Query = {
  query(text: string, values?: unknown[]): Promise<unknown[]>;
  /** Several statements at once, with no values. */
  run(script: string): Promise<void>;
};

export type Sql = Query & { transaction<T>(work: (tx: Query) => Promise<T>): Promise<T>; close(): Promise<void> };

const on = (db: pg.Pool | pg.PoolClient): Query => ({
  query: async (text, values = []) => (await db.query<Record<string, unknown>>(text, values)).rows,
  run: async (script) => {
    await db.query(script);
  },
});

/** @internal Left out of the types that are published: they would need `@types/pg`, which an app may not have. */
export function poolSql(pool: pg.Pool): Sql {
  // A connection lost while nothing uses it, such as when Postgres restarts. The next query opens another.
  pool.on("error", () => { console.error("ask-us: lost a connection to the database"); });
  return {
    ...on(pool),
    close: () => pool.end(),
    async transaction(work) {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        const result = await work(on(client));
        await client.query("COMMIT");
        client.release();
        return result;
      } catch (error) {
        // A connection that can't roll back is thrown away, and the first error is the one to tell.
        await client.query("ROLLBACK").then(() => { client.release(); }, () => { client.release(true); });
        throw error;
      }
    },
  };
}
