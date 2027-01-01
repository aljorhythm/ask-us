// The page at /app, as `npm run build:web` wrote it, and what it asks for. Only for whoever is signed in and on support.
import { readdir, readFile } from "node:fs/promises";
import { z } from "zod";
import { escape, html } from "./page.ts";

/** An address of the page, to go to after signing in. */
export const Place = z.union([z.literal("/app"), z.templateLiteral(["/app/threads/", z.uuid()])]);
export type Place = z.infer<typeof Place>;

/** The page's one file of HTML, and the files that names, by their address. */
export type Web = { page: string; files: Map<string, { type: string; body: Uint8Array<ArrayBuffer> }> };

const types = new Map([["js", "text/javascript; charset=utf-8"], ["css", "text/css; charset=utf-8"]]);

/** All of it is read when the app starts, so a build that isn't there stops it then, and no request names a file. */
export async function built(folder: URL): Promise<Web> {
  const page = await readFile(new URL("index.html", folder), "utf8").catch(() => { throw new Error("The page at /app isn't built: run npm run build:web."); });
  const files: Web["files"] = new Map();
  for (const name of await readdir(new URL("assets/", folder))) {
    const type = types.get(name.split(".").at(-1) ?? "");
    if (!type) throw new Error(`The page at /app has a file of a kind it doesn't serve: ${name}.`);
    files.set(`/app/assets/${name}`, { type, body: new Uint8Array(await readFile(new URL(`assets/${name}`, folder))) });
  }
  return { page, files };
}

/** The same for everyone, and nothing of what people wrote is in them. Their names change with what's in them. */
export function file({ files }: Web, path: string): Response | undefined {
  const found = files.get(path);
  return found && new Response(found.body, { headers: { "content-type": found.type, "cache-control": "public, max-age=31536000, immutable", "x-content-type-options": "nosniff" } });
}

/** It runs our own script and no other, and talks to us and nobody else. */
const rules = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'";
const page = ({ page }: Web) => new Response(page, { headers: { "content-type": "text/html; charset=utf-8", "content-security-policy": rules, "cache-control": "no-store", "referrer-policy": "same-origin", "x-content-type-options": "nosniff" } });

/** Whether our own page sent this, if it could change something. A browser says itself where a request came from, and no page can change that. */
export const fromOurPage = (request: Request, at: string) => request.method === "GET" || request.headers.get("origin") === at;

export type Reader = {
  name: string;
  /** Them as someone on support: `makers.support(...)`. What they don't reach, they aren't sent. */
  as: { inside: (request: Request) => Promise<Response> };
  /** Whether there is a sign-in to end. */
  signOut: boolean;
};

/** The page, or an answer to what it asks: who they are, and ask-us's own API for reading threads and writing in one, as them. */
export async function inbox(request: Request, web: Web, { name, as, signOut }: Reader): Promise<Response> {
  const url = new URL(request.url);
  const reads = request.method === "GET";
  if (reads && !isApi(url)) return page(web);
  const path = isApi(url) ? url.pathname.slice("/app/api".length) : "";
  if (reads && path === "/me") return Response.json({ name, signOut }, { headers: unkept });
  if (!(reads ? /^\/threads(\/[^/]+)?$/ : /^\/threads\/[^/]+\/log$/).test(path)) return refusal(404, "not_found", "There is no such call.");
  const answer = await as.inside(new Request(`http://ask-us${path}${url.search}`, request));
  return new Response(answer.body, { status: answer.status, headers: { "content-type": "application/json", ...unkept } });
}

const unkept = { "cache-control": "no-store" };
export const isApi = (url: URL) => url.pathname.startsWith("/app/api/");
/** In the same words as ask-us's own refusals, since the page reads both. */
export const refusal = (status: number, code: string, message: string) => Response.json({ error: { code, message } }, { status, headers: unkept });

const css = `
  main { max-width: 34rem; margin: 12vh auto 2rem; padding: 0 1.25rem }
  button { font: inherit; padding: .4rem .9rem; border: 1px solid var(--line); border-radius: .6rem; background: var(--pane); color: inherit; cursor: pointer }`;

/** For someone signed in who isn't on support. */
export const notOnSupport = (name: string) => html({ css, status: 403, body: `<main><h1>These pages are for ask-us's makers</h1>
<p>You're signed in as ${escape(name)}, who isn't one of them. To tell them something, <a href="/">connect your agent</a>.</p>
<form method="post" action="/sign-out"><button>Sign out</button></form></main>` });
