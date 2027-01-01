import { readBody, tooLarge } from "./body.ts";
import { reporterGuide } from "./guide.ts";
import { reach, signedIn, type Copy, type Reporter } from "./reach.ts";

export type ProxyOptions = Copy & {
  /** Who is signed in, from the app's own sign-in on the request. Nothing: they are refused. */
  reporter: (request: Request) => Reporter | undefined | Promise<Reporter | undefined>;
};

const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

const isJson = (type: string | null) => type?.split(";")[0]?.trim().toLowerCase() === "application/json";

const refuse = (status: number, code: string, message: string) => Response.json({ error: { code, message } }, { status });

/** Passes a reporter's calls on to ask-us, from a path of the app's own. A web-standard handler: a Request in, a Response out. */
export function askUsProxy({ reporter, ...copy }: ProxyOptions): (request: Request) => Promise<Response> {
  return async (request) => {
    const at = new URL(request.url);
    const [path, id, log] = /\/threads(?:\/([^/]+)(\/log)?)?$/.exec(at.pathname) ?? [];
    const base = at.pathname.replace(/\/threads(\/.*)?$|\/$/, "");
    if (!path && request.method === "GET") return reporterGuide(base);
    const passedOn = path && (request.method === "GET" ? !log : request.method === "POST" && (!id || log));
    if (!passedOn) return refuse(404, "not_found", `There is no such call. GET ${base || "/"} says which there are.`);
    if (id && !uuid.test(id)) return refuse(404, "not_found", "There is no such thread.");
    const who = signedIn(await reporter(request));
    if (!who) return refuse(401, "unknown_caller", "Sign in to the app, or check the sign-in you sent.");
    const body = request.method === "POST" ? await readBody(request) : "";
    if (body === undefined) return refuse(413, "too_long", tooLarge);
    // A form on another site posts with the person's cookies, but can't send this type. A script there can, only if the app lets it.
    if (request.method === "POST" && !isJson(request.headers.get("content-type"))) return refuse(415, "invalid", "Send JSON, and say so: content-type: application/json.");
    try {
      const response = await reach(copy, who, request.method, path + at.search, request.method === "POST" ? body : undefined);
      return new Response(await response.text(), { status: response.status, headers: { "content-type": "application/json", "cache-control": "private, no-store" } });
    } catch {
      return refuse(502, "unreachable", "The makers can't be reached. Try again in a while.");
    }
  };
}
