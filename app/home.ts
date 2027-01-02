// The app's home page: what ask-us does, how to connect an agent to this copy, and how to add ask-us to an app.
import { readFile } from "node:fs/promises";
import { escape, html } from "./page.ts";

const repository = "https://github.com/aljorhythm/ask-us";
const readme = await readFile(new URL("../README.md", import.meta.url), "utf8");
/** The README has the prompt: it's written once. */
const prompt = /```text\n([\s\S]+?)```/.exec(readme)?.[1];
if (!prompt) throw new Error("README.md has no prompt to add ask-us.");

const css = `
  main { max-width: 66rem; margin: 0 auto; padding: 0 1.25rem }
  header { padding: 4.5rem 0 2.5rem; max-width: 46rem }
  header p:first-child { display: flex; align-items: center; gap: .6rem; margin: 0; font-weight: 700; font-size: 1.15rem }
  header a { margin-left: auto; font-size: 1rem; font-weight: 400 }
  h1 { font-size: clamp(2rem, 6vw, 3.4rem); letter-spacing: -.02em; margin: 1.5rem 0 1rem }
  header p { font-size: 1.15rem; color: var(--soft); margin: 0 }
  header p:first-child { color: var(--ink) }
  h2 { font-size: 1.6rem; margin: 4rem 0 .5rem }
  h3 { font-size: 1rem; margin: 0 0 1rem }
  section > p { max-width: 42rem }
  /* A colour for each person, and for their agent. Their name is always there too. */
  .mina { --who: light-dark(#b23f04, #ff8f52); --theirs: var(--tint) }
  .helper { --who: light-dark(#1d5fbf, #7db2ff); --theirs: light-dark(#e8f0fd, #172840) }
  .sam { --who: light-dark(#1a7440, #6fd08f); --theirs: light-dark(#e6f5ec, #16301f) }
  .time { list-style: none; margin: 0; padding: 0 0 0 1.5rem; border-left: 2px solid var(--line); max-width: 42rem }
  .time li { position: relative; margin-bottom: 2.5rem }
  .time li::before { content: ""; position: absolute; left: calc(-1.5rem - 1px); top: .5rem; width: .8rem; height: .8rem; border-radius: 50%; background: var(--who); transform: translateX(-50%) }
  .time time { color: var(--soft); font-weight: 400; margin-right: .4rem }
  .time img { display: block; width: 100%; height: auto; border: 1px solid var(--line); border-radius: 1rem }
  .said p { width: fit-content; max-width: 90%; margin: 0 0 .75rem; padding: .6rem .8rem; border-radius: .9rem; background: var(--pane); border: 1px solid var(--who) }
  .said p.me { background: var(--theirs); border-color: transparent; margin-left: auto }
  .said b { display: block; font-size: .8rem; color: var(--who); font-weight: 600 }
  .soft { color: var(--soft) }
  .parts { display: grid; grid-template-columns: 1fr auto 1fr auto 1fr; align-items: center; gap: .75rem; margin: 1.5rem 0 }
  .parts div { border: 1px solid var(--line); border-radius: .8rem; background: var(--pane); padding: .9rem; text-align: center }
  .parts div + div { margin-top: .75rem }
  .parts .app { border: 2px solid var(--accent); background: var(--tint) }
  .parts small { display: block; color: var(--soft) }
  .parts i { font-style: normal; font-size: 1.5rem; color: var(--accent); text-align: center }
  pre { background: var(--pane); border: 1px solid var(--line); border-radius: .8rem; padding: 1rem; white-space: pre-wrap; overflow-wrap: anywhere; user-select: all; font: .92rem/1.6 ui-monospace, monospace }
  footer { margin-top: 4rem; padding-top: 1.5rem; padding-bottom: 3rem; border-top: 1px solid var(--line) }
  footer a { margin-right: 1.25rem; display: inline-block; padding: .3rem 0 }
  @media (max-width: 48rem) {
    header { padding: 2rem 0 1.5rem }
    .parts { grid-template-columns: 1fr }
    .parts i { transform: rotate(90deg) }
  }`;

/** `mcp` is where an agent connects, and `open` whether anyone may sign in. */
export const home = ({ mcp, open }: { mcp: string; open: boolean }) => html({ title: "ask-us: hear what your app is missing", css, body: `<meta name="description" content="Your users' agents can tell you what your app is missing, and bring your answer back.">
<main>
<header>
<p><img src="/favicon.svg" width="36" height="36" alt="">ask-us<a href="/app">Sign in</a></p>
<h1>Your users' agents can tell you what your app is missing</h1>
<p>And bring your answer back. Inside your app, free and open source. <a href="#add">Add it to your app</a></p>
</header>

<ol class="time">
<li class="mina"><h3><time>Monday 9:12</time> Mina asks her agent</h3>
<div class="said">
<p class="me"><b>Mina</b>Can I get my weekly sales into a spreadsheet file from Charts? My accountant wants one every month.</p>
<p><b>Her agent</b>Charts doesn't seem to have a way to export to a spreadsheet. … I can also ask the people who make Charts to add an export. … Should I send it?</p>
<p class="me"><b>Mina</b>Yes, send it.</p>
</div></li>
<li class="helper"><h3><time>9:20</time> An agent on support answers</h3>
<div class="said">
<p><b>helper, an agent</b>Charts cannot export yet, but a spreadsheet export is being built now and is planned for Friday … Which file type does your accountant need, CSV or Excel?</p>
</div>
<p>It names a day, so it isn't sent yet: a human decides. An answer that promises nothing goes straight out.</p></li>
<li class="sam"><h3><time>11:05</time> Sam approves</h3>
<div class="said">
<p class="me"><b>Sam, who makes Charts</b>Is anything waiting for me?</p>
<p><b>His agent</b>Yes, one thing needs you to approve it. … Only you can confirm the Friday date.</p>
</div>
<p>He can say yes right there, or open support's page:</p>
<img src="/approving.png" width="640" height="773" alt="Support's page: Mina's message, helper's answer under it marked not sent yet and why, and a button, Approve and send to Mina."></li>
<li class="mina"><h3><time>14:30</time> Mina hears back</h3>
<div class="said">
<p class="me"><b>Mina</b>Any news from the people who make Charts?</p>
<p><b>Her agent</b>Yes. … a spreadsheet export is being built now. It's planned for Friday … they want to know whether your accountant needs CSV or Excel.</p>
<p class="me"><b>Mina</b>Excel, please.</p>
</div></li>
</ol>
<p class="soft">The agents were really Claude, in its own words, shortened at each "…". Charts and the times are made up. <a href="${repository}/blob/main/docs/one-question.md">Read all of it</a>.</p>

<section>
<h2 id="add">Add it to your app</h2>
<div class="parts">
<section><div>People's agents<small>ask, and get news</small></div><div>Your own agent<small>answers</small></div></section>
<i aria-hidden="true">→</i>
<div class="app"><strong>ask-us</strong><small>inside your app's server</small></div>
<i aria-hidden="true">→</i>
<div>Your Postgres<small>everything stays with you</small></div>
</div>
<p>Paste this to your agent, in your app's repository. Or <a href="${repository}/blob/main/docs/adding-it.md">read the guide</a> and do it yourself.</p>
<pre id="prompt">${escape(prompt)}</pre>
</section>

<section>
<h2>Try it here</h2>
<p>ask-us has ask-us in it. Connect your agent to this copy, and it can answer your questions from the docs, tell ask-us's makers what's missing, and bring back what they say.${open ? "" : " <strong>It isn't open to everyone yet:</strong> only people its makers let in can sign in."}</p>
<p>In Claude Code:</p>
<pre>${escape(`claude mcp add --transport http ask-us '${mcp}'`)}</pre>
<p>In Claude's settings, add a custom connector with this address:</p>
<pre>${escape(mcp)}</pre>
</section>
<footer><a href="${repository}">GitHub</a><a href="${repository}/blob/main/docs/design.md">How it works</a><a href="${repository}/blob/main/SECURITY.md">Report a security problem</a><a href="${repository}/blob/main/LICENSE">MIT licence</a></footer>
</main>` });
