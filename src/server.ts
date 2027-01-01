import { createServer, type IncomingMessage } from "node:http";
import { Readable } from "node:stream";
import pg from "pg";
import { humanOfTheApp, type Reaches } from "./callers.ts";
import { reason } from "./failure.ts";
import { handler, theApp, type Options } from "./http.ts";
import { migrate } from "./migrate.ts";
import { Database, setting } from "./setting.ts";
import { poolSql, type Sql } from "./sql.ts";

/**
 * ask-us, on a Postgres database: the app's own will do, since its tables are in a schema of theirs, `ask_us`. Inside the app, give
 * it to `askUs`, `askUsProxy` or `askUsMcp` in place of an address and a key. `listen` runs it as a server of its own instead.
 * With no database it throws at once, saying so: a setting that may be missing can be given as it is.
 */
export function createAskUs({ database, ...options }: { database: string | undefined } & Options) {
  return askUsOn(poolSql(new pg.Pool({ connectionString: setting("database", Database, database) })), options);
}

export function askUsOn(sql: Sql, options: Options = {}) {
  const asApp = handler(sql, options, theApp);
  const withCredentials = handler(sql, options);
  let tables: Promise<void> | undefined;
  /** The tables are brought up to date before the first request. If that fails the app carries on, and the next request tries again. */
  const once = (handle: (request: Request) => Promise<Response>) => async (request: Request) => {
    tables ??= migrate(sql);
    try {
      await tables;
    } catch (error) {
      tables = undefined;
      console.error("ask-us: its tables couldn't be brought up to date:", reason(error));
      throw error;
    }
    return handle(request);
  };
  return {
    /** For the app's own code only: it's trusted to say who the reporter is. Never put it on an address. */
    inside: once(asApp),
    /**
     * One human on support, whom the app has signed in and knows to be on it: for `supportTools`. `id` is the app's own for them, which never
     * changes, and `name` is how they're tagged and what the person who asked sees. They reach every thread (`all`), or those
     * they're tagged in by name (`tagged`, for someone new). For the app's own code only, as `inside` is.
     */
    support: (human: { id: string; name: string; reaches?: Reaches | undefined }) => ({ inside: once(handler(sql, options, () => humanOfTheApp(sql, human))) }),
    /** The whole API, for whoever has credentials: what support uses. The app may serve it on an address. */
    handle: once(withCredentials),
    listen: (port: number) => serve(sql, port, options),
    close: () => sql.close(),
  };
}

type Running = { port: number; close: () => Promise<void> };

/** Brings the tables up to date, then answers. Resolves once it's listening. */
export async function serve(sql: Sql, port: number, options: Options = {}): Promise<Running> {
  await migrate(sql);
  const running = await listen(handler(sql, options), port);
  return { ...running, close: async () => { await running.close(); await sql.close(); } };
}

/** Puts a web-standard handler on a port, of every address this computer has unless told which. */
export async function listen(handle: (request: Request) => Promise<Response>, port: number, host?: string): Promise<Running> {
  const server = createServer((incoming, outgoing) => {
    const request = toRequest(incoming);
    if (!request) {
      outgoing.writeHead(400).end();
      return;
    }
    void handle(request).then(async (response) => {
      outgoing.writeHead(response.status, Object.fromEntries(response.headers));
      outgoing.end(Buffer.from(await response.arrayBuffer())); // not as text, which would spoil a picture
    }).catch((error: unknown) => {
      // One request that fails is never the end of the server.
      console.error("ask-us: a request failed:", error instanceof Error ? error.name : "failed");
      if (!outgoing.headersSent) outgoing.writeHead(500);
      outgoing.end();
    });
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject).listen({ port, ...(host !== undefined && { host }) }, resolve);
  });
  const address = server.address();
  return {
    port: typeof address === "object" && address ? address.port : port,
    close: async () => { await new Promise((resolve) => server.close(resolve)); },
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
