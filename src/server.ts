import { createServer, type IncomingMessage } from "node:http";
import { Readable } from "node:stream";
import pg from "pg";
import { handler, type Options } from "./http.ts";
import { migrate } from "./migrate.ts";
import { poolSql, type Sql } from "./sql.ts";

/** A copy of ask-us, on its own Postgres database. */
export function createAskUs({ database, ...options }: { database: string } & Options) {
  const sql = poolSql(new pg.Pool({ connectionString: database }));
  return { listen: (port: number) => serve(sql, port, options) };
}

/** Brings the tables up to date, then answers. Resolves once it's listening. */
export async function serve(sql: Sql, port: number, options: Options = {}): Promise<{ port: number; close: () => Promise<void> }> {
  await migrate(sql);
  const handle = handler(sql, options);
  const server = createServer((incoming, outgoing) => {
    const request = toRequest(incoming);
    if (!request) {
      outgoing.writeHead(400).end();
      return;
    }
    void handle(request).then(async (response) => {
      outgoing.writeHead(response.status, Object.fromEntries(response.headers));
      outgoing.end(await response.text());
    });
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject).listen(port, resolve);
  });
  const address = server.address();
  return {
    port: typeof address === "object" && address ? address.port : port,
    close: async () => {
      await new Promise((resolve) => server.close(resolve));
      await sql.close();
    },
  };
}

/** Nothing if it can't be one, such as an address that isn't a URL. */
function toRequest(incoming: IncomingMessage): Request | undefined {
  const headers = new Headers();
  for (const [name, value] of Object.entries(incoming.headers)) if (value !== undefined) headers.set(name, String(value));
  const method = incoming.method ?? "GET";
  const body = method === "GET" || method === "HEAD" ? {} : { body: Readable.toWeb(incoming), duplex: "half" as const };
  try {
    return new Request(`http://ask-us${incoming.url ?? "/"}`, { method, headers, ...body });
  } catch {
    return undefined;
  }
}
