import { readBody } from "./body.ts";
import { reach, type Copy, type Reporter } from "./reach.ts";

export type ProxyOptions = Copy & {
  /** Who is signed in, from the app's own sign-in on the request. Nothing: they are refused. */
  reporter: (request: Request) => Reporter | undefined | Promise<Reporter | undefined>;
};

const uuid = "[0-9a-fA-F]{8}(?:-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}";
const calls = [
  { method: "GET", path: new RegExp(`/threads(?:/${uuid})?$`) },
  { method: "POST", path: new RegExp(`/threads(?:/${uuid}/log)?$`) },
];

const refuse = (status: number, code: string, message: string) => Response.json({ error: { code, message } }, { status });

/** Passes a reporter's calls on to ask-us, from a path of the app's own. A web-standard handler: a Request in, a Response out. */
export function askUsProxy({ url, key, reporter }: ProxyOptions): (request: Request) => Promise<Response> {
  return async (request) => {
    const at = new URL(request.url);
    const path = calls.find((call) => call.method === request.method)?.path.exec(at.pathname)?.[0];
    if (!path) return refuse(404, "not_found", "There is nothing here.");
    const who = await reporter(request);
    if (!who?.id) return refuse(401, "unknown_caller", "Sign in first.");
    const body = request.method === "POST" ? await readBody(request) : "";
    if (body === undefined) return refuse(413, "too_long", "The request is over 64 KB.");
    try {
      const response = await reach({ url, key }, who, request.method, path + at.search, request.method === "POST" ? body : undefined);
      return new Response(await response.text(), { status: response.status, headers: { "content-type": "application/json", "cache-control": "private, no-store" } });
    } catch {
      return refuse(502, "unreachable", "The makers can't be reached. Try again in a while.");
    }
  };
}
