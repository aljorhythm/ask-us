import { z } from "zod";
import { readBody, tooLarge } from "./body.ts";
import { authorise, giveKey, isMaster, takeKey, type Caller } from "./callers.ts";
import type { Check } from "./check.ts";
import { parseEntry, ThreadId } from "./entry.ts";
import { Failure } from "./failure.ts";
import { MasterKey, setting } from "./setting.ts";
import { parseFilter } from "./filter.ts";
import { supportGuide } from "./guide.ts";
import { description } from "./openapi.ts";
import { Known, wrongWith } from "./reach.ts";
import type { Sql } from "./sql.ts";
import { addEntry, forget, listSupport, listThreads, readThread, startThread, takeNext, type Someone } from "./store.ts";

const answer = (status: number, body: unknown) => Response.json(body, { status });
const failed = (failure: Failure) => answer(failure.status, { error: { code: failure.code, message: failure.message, ...(failure.retryAt && { retryAt: failure.retryAt }) } });

export type Options = {
  /** Decides which answers from an agent need a human. Without it, they all do. */
  check?: Check | undefined;
  /** Whoever has it gives agents their keys and takes them away, and can do nothing else with it. Without it, nobody can over the API. */
  masterKey?: string | undefined;
};

type Who = (request: Request) => Promise<Caller | undefined>;

/** The app itself, when ask-us runs inside it: nothing else can call it there, so it needs no key. */
export const theApp: Who = () => Promise.resolve({ id: "app", type: "app", name: "app", shows: [], reaches: "all" });

/** The whole API: a web-standard Request in, a Response out. `who` is calling is by their credentials, unless told otherwise. */
export function handler(sql: Sql, options: Options = {}, who: Who = (request) => authorise(sql, request.headers.get("authorization"))): (request: Request) => Promise<Response> {
  const masterKey = setting("masterKey", MasterKey.optional(), options.masterKey);
  return async (request) => {
    try {
      return await route(sql, request, options.check, masterKey, who);
    } catch (error) {
      if (error instanceof Failure) return failed(error);
      // Its name and where, and not its message: that can hold what someone wrote.
      console.error("ask-us:", error instanceof Error ? [error.name, ...(error.stack?.split("\n").filter((line) => line.startsWith("    at ")) ?? [])].join("\n") : "failed");
      return answer(500, { error: { code: "broken", message: "Something went wrong in ask-us. Try again in a while." } });
    }
  };
}

async function route(sql: Sql, request: Request, check: Check | undefined, masterKey: MasterKey | undefined, who: Who): Promise<Response> {
  const url = new URL(request.url);
  const at = `${request.method} ${url.pathname}`;
  if (at === "GET /health") {
    await sql.query("SELECT 1");
    return answer(200, { ok: true });
  }

  if (at === "GET /") return supportGuide();
  if (at === "GET /openapi.json") return answer(200, description);

  const [, agent] = /^\/agents\/([^/]+)$/.exec(url.pathname) ?? [];
  if (agent && (request.method === "PUT" || request.method === "DELETE")) {
    if (masterKey === undefined || !isMaster(masterKey, request.headers.get("authorization"))) throw new Failure("unknown_caller", "Only the master key can do this.");
    if (request.method === "PUT") return answer(200, { name: agent, key: await giveKey(sql, agent) });
    await takeKey(sql, agent);
    return new Response(null, { status: 204 });
  }

  const caller = await who(request);
  if (!caller) throw new Failure("unknown_caller", "These credentials aren't known. Send a key, or a username and password.");
  const someone = identity(caller, request.headers.get("ask-us-reporter"), request.headers.get("ask-us-session"));

  if (at === "GET /threads") return answer(200, await listThreads(sql, someone, parseFilter(url.searchParams, someone.actor)));
  if (at === "POST /threads/next") return answer(200, { thread: await takeNext(sql, someone) });
  if (at === "GET /support") return answer(200, { support: await listSupport(sql, someone.actor) });
  if (at === "POST /threads") return answer(201, { thread: await startThread(sql, onlyReporter(someone), parseEntry(await json(request), someone.actor)) });
  if (at === "DELETE /reporter") {
    await forget(sql, onlyReporter(someone).actor);
    return new Response(null, { status: 204 });
  }
  const [, given = "", log] = /^\/threads\/([^/]+)(\/log)?$/.exec(url.pathname) ?? [];
  if ((request.method === "GET" && given && !log) || (request.method === "POST" && log)) {
    const { data: id } = ThreadId.safeParse(given);
    if (!id) throw new Failure("not_found", "There is no such thread.");
    if (!log) return answer(200, { thread: await readThread(sql, someone, id) });
    return answer(201, await addEntry(sql, someone, id, parseEntry(await json(request), someone.actor), check));
  }
  throw new Failure("not_found", "There is no such call. GET / says which there are.");
}

/** What an agent's harness calls its session. Only to tell one from another, so the agent is taken at its word. */
const Session = z.string().regex(/^[\w.:-]{1,100}$/);

/** Who is reading or writing: the actor an entry captures. The app only ever speaks for one reporter. */
function identity(caller: Caller, header: string | null, said: string | null): Someone {
  if (said !== null && caller.type !== "agent support") throw new Failure("invalid", "Ask-Us-Session is for an agent's key only.");
  const { data: session, error: wrong } = Session.optional().safeParse(said ?? undefined);
  if (wrong) throw new Failure("invalid", "Ask-Us-Session is up to 100 letters, digits, and - _ . :");
  if (caller.type !== "app") {
    if (header !== null) throw new Failure("invalid", "Ask-Us-Reporter is for the app's key only.");
    return { actor: { identity: { provider: "ask-us", id: caller.id }, type: caller.type, name: caller.name, ...(session !== undefined && { session }) }, shows: caller.shows, reaches: caller.reaches };
  }
  const given = new URLSearchParams(header ?? "");
  const field = (name: string) => given.get(name) ?? undefined;
  const { data, error } = Known.safeParse({ id: field("id"), name: field("name"), role: field("role"), ref: field("ref") });
  if (error) throw new Failure("invalid", `Say who this is for: Ask-Us-Reporter: id=...&name=..., URL-encoded. ${wrongWith(error)}`);
  const { id, name, role, ref } = data;
  return { actor: { identity: { provider: "app", id }, type: "reporter", ...(name ? { name } : {}), ...(role ? { role } : {}), ...(ref ? { ref } : {}) }, shows: [] };
}

function onlyReporter(someone: Someone): Someone {
  if (someone.actor.type !== "reporter") throw new Failure("not_allowed", "Only the app can do this, for a reporter.");
  return someone;
}

async function json(request: Request): Promise<unknown> {
  const body = await readBody(request);
  if (body === undefined) throw new Failure("too_long", tooLarge);
  try {
    return JSON.parse(body);
  } catch {
    throw new Failure("invalid", "The body isn't JSON.");
  }
}
