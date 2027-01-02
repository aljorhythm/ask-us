// Who may open support's page at /app, and what someone else is told. The page itself is the package's: src/page.ts.
import { z } from "zod";
import { escape, html } from "./page.ts";

/** An address of the page, to go to after signing in. */
export const Place = z.union([z.literal("/app"), z.templateLiteral(["/app/threads/", z.uuid()])]);
export type Place = z.infer<typeof Place>;

/** Whether our own page sent this, if it could change something. A browser says itself where a request came from, and no page can change that. */
export const fromOurPage = (request: Request, at: string) => request.method === "GET" || request.headers.get("origin") === at;

export const isApi = (url: URL) => url.pathname.startsWith("/app/api/");

const css = `
  main { max-width: 34rem; margin: 12vh auto 2rem; padding: 0 1.25rem }
  button { font: inherit; padding: .4rem .9rem; border: 1px solid var(--line); border-radius: .6rem; background: var(--pane); color: inherit; cursor: pointer }`;

/** For someone signed in who isn't on support. */
export const notOnSupport = (name: string) => html({ css, status: 403, body: `<main><h1>These pages are for ask-us's makers</h1>
<p>You're signed in as ${escape(name)}, who isn't one of them. To tell them something, <a href="/">connect your agent</a>.</p>
<form method="post" action="/sign-out"><button>Sign out</button></form></main>` });
