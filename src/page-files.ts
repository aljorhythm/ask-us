import { readdirSync, readFileSync } from "node:fs";
import { z } from "zod";
import { setting } from "./setting.ts";

/** The page as it's built: its one file of HTML, and the files that names, by their names. */
export type Files = { html: string; assets: Map<string, { type: string; body: Uint8Array<ArrayBuffer> }> };

export type PageOptions = {
  /** The address you serve it at, such as `/support`: give it every request there and under it. */
  at: string;
  /** What your app is called, as the page says it. */
  app: string;
  /** The address of your app's icon, such as `/favicon.svg`. Left out, there is none. */
  icon?: string | undefined;
  /** Where the page's button to sign out posts to. Left out, there is none. */
  signOut?: string | undefined;
};

/** Who is reading: someone your app has signed in, and knows to be on support. */
export type Reader = {
  name: string;
  /** Them as someone on support: `makers.support({ id, name, reaches })`. What they don't reach, they aren't sent. */
  as: { inside: (request: Request) => Promise<Response> };
};

const types = new Map([["js", "text/javascript; charset=utf-8"], ["css", "text/css; charset=utf-8"]]);

/** All of it is read when the app starts, so a build that isn't there stops it then, and no request names a file. */
export function built(folder: URL): Files {
  const read = (name: string) => {
    try {
      return readFileSync(new URL(name, folder));
    } catch {
      throw new Error("Support's page isn't built: run npm run build:web.");
    }
  };
  const html = read("index.html").toString("utf8");
  const assets: Files["assets"] = new Map();
  for (const name of readdirSync(new URL("assets/", folder))) {
    const type = types.get(name.split(".").at(-1) ?? "");
    if (!type) throw new Error(`Support's page has a file of a kind it doesn't serve: ${name}.`);
    assets.set(name, { type, body: new Uint8Array(read(`assets/${name}`)) });
  }
  return { html, assets };
}

// Both are written into the HTML, so they're plain paths of the app's own, and nothing that could end an attribute.
const At = z.string().regex(/^(\/[\w-]+)+$/, "it has to be a path of your app's, such as /support, with no / at the end.");
const Own = z.string().regex(/^(\/[\w.-]+)+$/, "it has to be a path of your app's, such as /favicon.svg.").optional();

const unkept = { "cache-control": "no-store" };
/** In the same words as ask-us's own refusals, since the page reads both. */
export const refusal = (status: number, code: string, message: string): Response => Response.json({ error: { code, message } }, { status, headers: unkept });

/** It runs our own script and no other, and talks to the app it's in and nobody else. */
const rules = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'";

/**
 * Whether the page itself sent this, and not another site through someone's browser. No form can send JSON, a script on another site has to
 * ask first and is never answered, and a browser says itself where a request came from.
 */
const fromThePage = ({ headers }: Request) => headers.get("content-type") === "application/json" && ["same-origin", null].includes(headers.get("sec-fetch-site"));

export function pageOf({ html, assets }: Files, options: PageOptions): (request: Request, reader: Reader) => Promise<Response> {
  const at = setting("at", At, options.at);
  const icon = setting("icon", Own, options.icon);
  const signOut = setting("signOut", Own, options.signOut);
  const { app } = options;
  const page = html.replaceAll('"./assets/', `"${at}/assets/`).replace('data-at="/app"', `data-at="${at}"`).replace("</head>", `${icon === undefined ? "" : `<link rel="icon" href="${icon}" />`}</head>`);

  return async (request, { name, as }) => {
    const url = new URL(request.url);
    const reads = request.method === "GET";
    const under = url.pathname.slice(at.length);
    if (!reads && !fromThePage(request)) return refusal(403, "not_allowed", "Only the page itself can send this.");
    if (reads && under.startsWith("/assets/")) {
      const file = assets.get(under.slice("/assets/".length));
      // The same for everyone, and nothing of what people wrote is in them. Their names change with what's in them.
      return file ? new Response(file.body, { headers: { "content-type": file.type, "cache-control": "public, max-age=31536000, immutable", "x-content-type-options": "nosniff" } }) : refusal(404, "not_found", "There is no such file.");
    }
    if (reads && !under.startsWith("/api/")) return new Response(page, { headers: { "content-type": "text/html; charset=utf-8", "content-security-policy": rules, "referrer-policy": "same-origin", "x-content-type-options": "nosniff", ...unkept } });
    const path = under.startsWith("/api/") ? under.slice("/api".length) : "";
    if (reads && path === "/me") return Response.json({ name, app, icon, signOut }, { headers: unkept });
    if (!(reads ? /^\/threads(\/[^/]+)?$/ : /^\/threads\/[^/]+\/log$/).test(path)) return refusal(404, "not_found", "There is no such call.");
    const answer = await as.inside(new Request(`http://ask-us${path}${url.search}`, request));
    return new Response(answer.body, { status: answer.status, headers: { "content-type": "application/json", ...unkept } });
  };
}
