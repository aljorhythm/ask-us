// The pages where someone on support reads what people wrote, in a browser. To read only: they answer and approve through their agent.
import { z } from "zod";
import { Listed, Refusal, Whole, type Entry } from "../src/support-tools.ts";
import { minute } from "../src/tools.ts";
import { escape, html } from "./page.ts";

/** An address of these pages, to go to after signing in. */
export const Place = z.union([z.literal("/app"), z.templateLiteral(["/app/threads/", z.uuid()])]);
export type Place = z.infer<typeof Place>;

export type InboxOptions = {
  /** Who is signed in, as someone on support: `makers.support(...)`. What they don't reach, they aren't shown. */
  as: { inside: (request: Request) => Promise<Response> };
  name: string;
  /** Whether there is a sign-in to end. */
  signOut: boolean;
};

const Show = z.enum(["waiting", "all"]).default("waiting");

export async function inbox(url: URL, { as, name, signOut }: InboxOptions): Promise<Response> {
  const show = (title: string, body: string, status = 200) => html({ title: `${title} · ask-us`, css, status, body: `<main>
<nav><a href="/app"><img src="/favicon.svg" width="28" height="28" alt="">Support</a><span>${escape(name)}</span>${signOut ? '<form method="post" action="/sign-out"><button>Sign out</button></form>' : ""}</nav>
${body}</main>` });
  const sorry = (why: string, status: number) => show("Not shown", `<h1>${why}</h1>\n<p><a href="/app">Back to the threads</a></p>`, status);

  const [, rest] = /^\/app\/(.+)$/.exec(url.pathname) ?? [];
  const id = rest === undefined ? undefined : z.templateLiteral(["threads/", z.uuid()]).safeParse(rest).data?.slice("threads/".length);
  if (rest !== undefined && id === undefined) return sorry(rest.startsWith("threads/") ? "There is no such thread" : "There is nothing here", 404);
  const which = Show.safeParse(url.searchParams.get("show") ?? undefined);
  if (!which.success) return sorry("There is no such list", 404);

  const path = id !== undefined ? `/threads/${id}` : which.data === "all" ? "/threads?sortBy=latestLastLog" : "/threads?waitingOn=me";
  const answer = await as.inside(new Request(`http://ask-us${path}`));
  const got: unknown = await answer.json();
  if (answer.status === 404) return sorry("There is no such thread", 404);
  if (!answer.ok) {
    return sorry(escape(Refusal.parse(got).error.message), answer.status);
  }
  if (id !== undefined) {
    const { thread } = z.object({ thread: Whole }).parse(got);
    return show(`From ${called(thread.reporter)}`, whole(thread));
  }
  return show(which.data === "all" ? "All threads" : "Waiting for you", list(z.object({ threads: z.array(Listed), more: z.boolean() }).parse(got), which.data));
}

/** For someone signed in who isn't on support. */
export const notOnSupport = (name: string) => html({ css, status: 403, body: `<main><h1>These pages are for ask-us's makers</h1>
<p>You're signed in as ${escape(name)}, who isn't one of them. To tell them something, <a href="/">connect your agent</a>.</p>
<form method="post" action="/sign-out"><button>Sign out</button></form></main>` });

// ── the list ─────────────────────────────────────────────────────────────────────────────────────────────────────────

function list({ threads, more }: { threads: Listed[]; more: boolean }, shown: z.infer<typeof Show>): string {
  const tab = (to: string, title: string, here: boolean) => `<a href="${to}"${here ? ' aria-current="page"' : ""}>${title}</a>`;
  return `<h1>What people told us</h1>
<div class="tabs">${tab("/app", "Waiting for you", shown === "waiting")}${tab("/app?show=all", "All", shown === "all")}</div>
${threads.length === 0 ? `<p class="none">${shown === "waiting" ? "Nothing waits for you." : "Nobody has written yet."}</p>` : `<ul class="threads">\n${threads.map(row).join("\n")}\n</ul>`}
${more ? `<p>There are more than these ${String(threads.length)}.</p>` : ""}`;
}

const row = ({ id, reporter, waitingOn, needsApproval, messages, first, last }: Listed) => `<li><a href="/app/threads/${id}">
<p class="top"><strong>${escape(called(reporter))}</strong>${time(last.at)}</p>
<p class="first">${escape(short(first))}</p>
${messages > 1 ? `<p class="last">${escape(called(last.actor))}: ${escape(short(last))}</p>` : ""}
<p class="marks">${state(waitingOn, needsApproval)}<span>${String(messages)} ${messages === 1 ? "message" : "messages"}</span></p></a></li>`;

// ── one thread ───────────────────────────────────────────────────────────────────────────────────────────────────────

function whole({ id, reporter, waitingOn, needsApproval, taken, log }: Whole): string {
  const waiting = new Set(needsApproval.map((e) => e.id));
  return `<h1>From ${escape(called(reporter))}</h1>
<p class="marks">${state(waitingOn, needsApproval)}${taken ? `<span>${escape(taken.by)} is working on it</span>` : ""}</p>
<ol class="log">
${log.map((e) => entry(e, waiting.has(e.id))).join("\n")}
</ol>
<section><h2>Answer or approve</h2>
<p>That goes through your own agent, connected to ask-us. Paste this to it:</p>
<pre>Read thread ${id} in ask-us's support inbox, and help me answer it.</pre></section>`;
}

function entry({ at, actor, view, text, refs, data, to, approval, approves }: Entry, waits: boolean): string {
  const fromThem = actor.type === "reporter";
  const note = !fromThem && !approval && !approves && !view.some((v) => v.type === "reporter");
  const marks = [
    ...(note ? ["Support only"] : []),
    ...(waits ? [`Not sent. It waits for approval${approval?.why ? `: ${approval.why}` : ""}`] : approval ? [approval.by === undefined ? "Never sent: a person wrote after it instead" : `Approved by ${approval.by}`] : []),
    ...(to?.length && !fromThem ? [`For ${to.join(", ")}`] : []),
  ];
  return `<li class="${fromThem ? "them" : note ? "note" : waits ? "held" : "us"}">
<p class="top"><strong>${escape(called(actor))}</strong>${actor.type === "agent support" ? "<span>agent</span>" : ""}${time(at)}</p>
${approves ? "<p>Approved the answer.</p>" : ""}${text === undefined ? "" : `<p class="text">${escape(text)}</p>`}
${refs?.length ? `<p class="about">About: ${refs.map((r) => escape(`${r.kind} ${r.ref}`)).join(", ")}</p>` : ""}${data ? `<pre>${escape(JSON.stringify(data, null, 2))}</pre>` : ""}
${marks.length ? `<p class="marks">${marks.map((m) => `<span>${escape(m)}</span>`).join("")}</p>` : ""}</li>`;
}

// ── parts of both ────────────────────────────────────────────────────────────────────────────────────────────────────

const called = ({ type, name, identity }: Entry["actor"]) => name ?? (type === "reporter" ? identity.id : "Support");
const short = ({ text, approves }: Entry) => (text === undefined ? (approves ? "Approved the answer." : "(no text)") : text.length > 200 ? `${text.slice(0, 200)}…` : text);

const state = (waitingOn: string[], needsApproval: Entry[]) => {
  const others = waitingOn.filter((who) => who !== "human"); // that one is only ever to approve something
  return `${needsApproval.length ? '<span class="now">Needs your approval</span>' : ""}${others.length || !waitingOn.length ? `<span>Waits on ${escape(others.join(", ") || "nobody")}</span>` : ""}`;
};

/** How long ago, since with no script a page can't know where its reader is. The exact time shows on hover. */
function time(at: Date): string {
  const seconds = Math.max(0, (Date.now() - at.getTime()) / 1000);
  const [size, unit] = seconds < 3600 ? [60, "minute"] as const : seconds < 86_400 ? [3600, "hour"] as const : [86_400, "day"] as const;
  const ago = seconds < 60 ? "just now" : seconds < 30 * 86_400 ? new Intl.RelativeTimeFormat("en", { numeric: "always" }).format(-Math.floor(seconds / size), unit) : at.toISOString().slice(0, 10);
  return `<time datetime="${at.toISOString()}" title="${minute(at)}">${ago}</time>`;
}

const css = `
  main { max-width: 46rem; margin: 0 auto; padding: 1rem 1.25rem 4rem }
  nav { display: flex; align-items: center; gap: 1rem; padding-bottom: 1rem; border-bottom: 1px solid var(--line) }
  nav a { display: flex; align-items: center; gap: .6rem; margin-right: auto; font-weight: 700; color: var(--ink); text-decoration: none }
  nav span { color: var(--soft) }
  form { margin: 0 }
  button { font: inherit; padding: .4rem .9rem; border: 1px solid var(--line); border-radius: .6rem; background: var(--pane); color: inherit; cursor: pointer }
  h1 { font-size: 1.6rem; margin: 1.75rem 0 1rem; overflow-wrap: anywhere }
  h2 { font-size: 1.1rem; margin: 2.5rem 0 .5rem }
  p { margin: .25rem 0 }
  .tabs { display: flex; gap: .5rem; margin-bottom: 1rem }
  .tabs a { padding: .45rem .9rem; border: 1px solid var(--line); border-radius: 2rem; text-decoration: none; color: var(--ink) }
  .tabs a[aria-current] { background: var(--accent); border-color: var(--accent); color: var(--on-accent); font-weight: 600 }
  .none { padding: 3rem 1rem; text-align: center; color: var(--soft); border: 1px dashed var(--line); border-radius: 1rem }
  ul, ol { list-style: none; margin: 0; padding: 0; display: grid; gap: .75rem }
  .threads a { display: block; padding: 1rem 1.15rem; border: 1px solid var(--line); border-radius: 1rem; background: var(--pane); color: var(--ink); text-decoration: none }
  .threads a:hover { border-color: var(--accent) }
  .top { display: flex; align-items: baseline; gap: .6rem; margin: 0 }
  .top span, time { color: var(--soft); font-size: .85rem }
  time { margin-left: auto; white-space: nowrap }
  .first, .last, .text { overflow-wrap: anywhere }
  .last, .about { color: var(--soft) }
  .text { white-space: pre-wrap }
  .marks { display: flex; flex-wrap: wrap; gap: .4rem; margin-top: .6rem }
  .marks span { padding: .1rem .6rem; border: 1px solid var(--line); border-radius: 1rem; font-size: .85rem; color: var(--soft); overflow-wrap: anywhere }
  .marks .now { background: var(--accent); border-color: var(--accent); color: var(--on-accent); font-weight: 600 }
  .log { margin-top: 1.25rem }
  .log li { padding: .85rem 1.1rem; border: 1px solid var(--line); border-radius: 1rem; background: var(--pane); min-width: 0 }
  .log .them { margin-right: 2rem }
  .log .us, .log .note, .log .held { margin-left: 2rem }
  .log .us { background: var(--tint); border-color: transparent }
  .log .note { background: none; border-style: dashed }
  .log .held { border: 2px solid var(--accent) }
  pre { margin: .5rem 0; padding: .8rem; border: 1px solid var(--line); border-radius: .6rem; background: var(--page); white-space: pre-wrap; overflow-wrap: anywhere; font: .88rem/1.5 ui-monospace, monospace }
  section pre { user-select: all }`;
