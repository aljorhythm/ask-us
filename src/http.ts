import { z } from "zod";
import { authorise, type Caller } from "./callers.ts";
import type { Check } from "./check.ts";
import { parseEntry } from "./entry.ts";
import { Failure } from "./failure.ts";
import type { Sql } from "./sql.ts";
import { addEntry, forget, listThreads, readThread, startThread, type Someone } from "./store.ts";

const largestBody = 64 * 1024;

const answer = (status: number, body: unknown) => Response.json(body, { status });
const failed = (failure: Failure) => answer(failure.status, { error: { code: failure.code, message: failure.message } });

/** `check` decides which answers from an agent need a human. Without it, they all do. */
export type Options = { check?: Check };

/** The whole API: a web-standard Request in, a Response out. */
export function handler(sql: Sql, options: Options = {}): (request: Request) => Promise<Response> {
  return async (request) => {
    try {
      return await route(sql, request, options);
    } catch (error) {
      if (error instanceof Failure) return failed(error);
      // Its name and where, and not its message: that can hold what someone wrote.
      console.error("ask-us:", error instanceof Error ? [error.name, ...(error.stack?.split("\n").filter((line) => line.startsWith("    at ")) ?? [])].join("\n") : "failed");
      return answer(500, { error: { code: "broken", message: "Something went wrong in ask-us. Try again in a while." } });
    }
  };
}

async function route(sql: Sql, request: Request, { check }: Options): Promise<Response> {
  const url = new URL(request.url);
  const at = `${request.method} ${url.pathname}`;
  if (at === "GET /health") {
    await sql.query("SELECT 1");
    return answer(200, { ok: true });
  }

  const caller = await authorise(sql, request.headers.get("authorization"));
  if (!caller) throw new Failure("unknown_caller", "These credentials aren't known. Send a key, or a username and password.");
  const someone = identity(caller, request.headers.get("ask-us-reporter"));

  if (at === "GET /threads") return answer(200, { threads: await listThreads(sql, someone.actor, parseFilter(url.searchParams)) });
  if (at === "POST /threads") return answer(201, { thread: await startThread(sql, onlyReporter(someone), parseEntry(await json(request))) });
  if (at === "DELETE /reporter") {
    await forget(sql, onlyReporter(someone).actor);
    return new Response(null, { status: 204 });
  }
  const [, id = "", log] = /^\/threads\/([^/]+)(\/log)?$/.exec(url.pathname) ?? [];
  if (z.uuid().safeParse(id).success) {
    if (request.method === "GET" && !log) return answer(200, { thread: await readThread(sql, someone.actor, id) });
    if (request.method === "POST" && log) return answer(201, { entry: await addEntry(sql, someone, id, parseEntry(await json(request)), check) });
  }
  throw new Failure("not_found", "There is nothing here.");
}

/** Who is reading or writing: the actor an entry captures. The app only ever speaks for one reporter. */
function identity(caller: Caller, header: string | null): Someone {
  if (caller.type !== "app") {
    if (header !== null) throw new Failure("invalid", "Ask-Us-Reporter is for the app's key only.");
    return { actor: { identity: { provider: "ask-us", id: caller.id }, type: caller.type, name: caller.name }, shows: caller.shows };
  }
  const reporter = new URLSearchParams(header ?? "");
  const [id, name, role] = [reporter.get("id"), reporter.get("name"), reporter.get("role")];
  if (header?.includes("%00")) throw new Failure("invalid", "Ask-Us-Reporter has a character that can't be kept.");
  if (!id) throw new Failure("invalid", "Say who this is for: Ask-Us-Reporter: id=...&name=..., URL-encoded.");
  return { actor: { identity: { provider: "app", id }, type: "reporter", ...(name ? { name } : {}), ...(role ? { role } : {}) }, shows: [] };
}

function onlyReporter(someone: Someone): Someone {
  if (someone.actor.type !== "reporter") throw new Failure("not_allowed", "Only the app can do this, for a reporter.");
  return someone;
}

const Filter = z.strictObject({
  expectedActor: z.literal("me").optional(),
  reporter: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(100),
  sortBy: z.enum(["earliestLastLog", "latestLastLog"]).default("earliestLastLog"),
});

function parseFilter(params: URLSearchParams) {
  const parsed = Filter.safeParse(Object.fromEntries(params));
  if (!parsed.success) throw new Failure("invalid", "Use expectedActor=me, reporter, limit (1 to 100) and sortBy (earliestLastLog or latestLastLog).");
  return parsed.data;
}

async function json(request: Request): Promise<unknown> {
  const body: AsyncIterable<Uint8Array> | Uint8Array[] = request.body ?? [];
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of body) {
    size += chunk.byteLength;
    if (size > largestBody) throw new Failure("too_long", "The request is over 64 KB.");
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new Failure("invalid", "The body isn't JSON.");
  }
}
