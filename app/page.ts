// What the pages that the server writes are made of. Each is one file with no script, in a browser's light or dark colours, and readable on a phone.
import { readFile } from "node:fs/promises";

export const escape = (text: string) => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
export const hidden = (fields: Record<string, string>) => Object.entries(fields).map(([name, value]) => `<input type="hidden" name="${name}" value="${escape(value)}">`).join("");

const style = await readFile(new URL("theme.css", import.meta.url), "utf8");

const card = `
  main { max-width: 29rem; margin: 12vh auto 2rem; padding: 2rem; background: var(--pane); border: 1px solid var(--line); border-radius: 1rem }
  @media (max-width: 32rem) { main { margin: 1rem; padding: 1.25rem } }
  h1 { font-size: 1.4rem; margin: 1rem 0; overflow-wrap: anywhere }
  h1 strong { color: var(--accent) }
  label { display: block; font-weight: 600 }
  button, input, select { font: inherit; width: 100%; padding: .7rem .9rem; margin: .35rem 0; border: 1px solid var(--line); border-radius: .6rem; background: var(--page); color: inherit }
  button { background: var(--accent); border-color: var(--accent); color: var(--on-accent); font-weight: 600; cursor: pointer }`;

const icon = (size: number) => `<img src="/favicon.svg" width="${String(size)}" height="${String(size)}" alt="">`;

/** Never in a frame, never kept. `same-origin`, since with no referrer at all a browser won't say where its form came from. */
export const html = ({ title = "ask-us", css, body, status = 200 }: { title?: string; css: string; body: string; status?: number }) => new Response(`<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escape(title)}</title>
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<style>${style}${css}
</style>
${body}
</html>
`, { status, headers: { "content-type": "text/html; charset=utf-8", "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; frame-ancestors 'none'; base-uri 'none'", "cache-control": "no-store", "referrer-policy": "same-origin" } });

/** A page that asks or says one thing, such as when signing in. */
export const page = (body: string, status = 200) => html({ css: card, body: `<main>${icon(44)}\n${body}</main>`, status });
