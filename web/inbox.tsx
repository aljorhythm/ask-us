// Where someone on support reads what people wrote. React writes every text as text, so nothing in one can run.
import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { useEffect, useState, type ReactNode } from "react";
import type { Entry, Listed, Whole } from "../src/support-reads.ts";
import { me, Refused, thread, threads, type Show } from "./api.ts";
import { addressOf, go, usePlace, type Place } from "./place.ts";

/** How often it looks for something new while it's open: milliseconds. Not while its tab is hidden, and at once when that's opened again. */
const every = 15_000;

export function Inbox() {
  const [client] = useState(() => new QueryClient({ defaultOptions: { queries: { refetchInterval: every, refetchOnWindowFocus: "always", retry: false } } }));
  return <QueryClientProvider client={client}><Page /></QueryClientProvider>;
}

function Page() {
  const place = usePlace();
  const who = useQuery({ queryKey: ["me"], queryFn: me, refetchInterval: false });
  return (
    <main>
      <nav>
        <To place={{ view: "waiting" }}><img src="/favicon.svg" width="28" height="28" alt="" />Support</To>
        {who.data && <span>{who.data.name}</span>}
        {who.data?.signOut && <form method="post" action="/sign-out"><button>Sign out</button></form>}
      </nav>
      {place.view === "nothing" ? <Sorry error={new Refused(404, "There is nothing at this address.")} />
        : place.view === "thread" ? <Thread key={place.id} id={place.id} /> : <Threads show={place.view} />}
    </main>
  );
}

// ── the list ─────────────────────────────────────────────────────────────────────────────────────────────────────────

function Threads({ show }: { show: Show }) {
  const { data, error } = useQuery({ queryKey: ["threads", show], queryFn: () => threads(show) });
  useTitle(show === "all" ? "All threads" : data?.threads.length ? `(${String(data.threads.length)}${data.more ? "+" : ""}) Waiting for you` : "Waiting for you");
  return (
    <>
      <h1>What people told us</h1>
      <div className="tabs">
        <To place={{ view: "waiting" }} here={show === "waiting"}>Waiting for you</To>
        <To place={{ view: "all" }} here={show === "all"}>All</To>
      </div>
      {error && <Sorry error={error} />}
      {data?.threads.length === 0 && <p className="none">{show === "waiting" ? "Nothing waits for you." : "Nobody has written yet."}</p>}
      {data && <ul className="threads">{data.threads.map((t) => <li key={t.id}><Row thread={t} /></li>)}</ul>}
      {data?.more && <p>There are more than these {data.threads.length}.</p>}
      {!data && !error && <p className="none">Loading…</p>}
    </>
  );
}

function Row({ thread: { id, reporter, waitingOn, needsApproval, messages, first, last } }: { thread: Listed }) {
  return (
    <To place={{ view: "thread", id }}>
      <p className="top"><strong>{called(reporter)}</strong><When at={last.at} /></p>
      <p className="first">{short(first)}</p>
      {messages > 1 && <p className="last">{called(last.actor)}: {short(last)}</p>}
      <p className="marks"><State waitingOn={waitingOn} needsApproval={needsApproval} /><span>{messages} {messages === 1 ? "message" : "messages"}</span></p>
    </To>
  );
}

// ── one thread ───────────────────────────────────────────────────────────────────────────────────────────────────────

function Thread({ id }: { id: string }) {
  const { data, error } = useQuery({ queryKey: ["thread", id], queryFn: () => thread(id) });
  useTitle(data ? `From ${called(data.reporter)}` : "A thread");
  return (
    <>
      {error && <Sorry error={error} />}
      {data ? <Log thread={data} /> : !error && <p className="none">Loading…</p>}
    </>
  );
}

function Log({ thread: { id, reporter, waitingOn, needsApproval, taken, log } }: { thread: Whole }) {
  return (
    <>
      <h1>From {called(reporter)}</h1>
      <p className="marks"><State waitingOn={waitingOn} needsApproval={needsApproval} />{taken && <span>{taken.by} is working on it</span>}</p>
      <ol className="log">{log.map((entry) => <Said key={entry.id} entry={entry} waits={needsApproval.some((e) => e.id === entry.id)} />)}</ol>
      <section>
        <h2>Answer or approve</h2>
        <p>That goes through your own agent, connected to ask-us. Paste this to it:</p>
        <pre>Read thread {id} in ask-us's support inbox, and help me answer it.</pre>
      </section>
    </>
  );
}

function Said({ entry: { at, actor, view, text, refs, data, to, approval, approves }, waits }: { entry: Entry; waits: boolean }) {
  const theirs = actor.type === "reporter";
  const note = !theirs && !approval && !approves && !view.some((v) => v.type === "reporter");
  const marks = [
    ...(note ? ["Support only"] : []),
    ...(waits ? [`Not sent. It waits for approval${approval?.why ? `: ${approval.why}` : ""}`] : approval ? [approval.by === undefined ? "Never sent: a person wrote after it instead" : `Approved by ${approval.by}`] : []),
    ...(to?.length && !theirs ? [`For ${to.join(", ")}`] : []),
  ];
  return (
    <li className={theirs ? "them" : note ? "note" : waits ? "held" : "us"}>
      <p className="top"><strong>{called(actor)}</strong>{actor.type === "agent support" && <span>agent</span>}<When at={at} /></p>
      {approves && <p>Approved the answer.</p>}
      {text !== undefined && <p className="text">{text}</p>}
      {refs?.length ? <p className="about">About: {refs.map((r) => `${r.kind} ${r.ref}`).join(", ")}</p> : null}
      {data && <pre>{JSON.stringify(data, null, 2)}</pre>}
      {marks.length > 0 && <p className="marks">{marks.map((m) => <span key={m}>{m}</span>)}</p>}
    </li>
  );
}

// ── parts of both ────────────────────────────────────────────────────────────────────────────────────────────────────

const called = ({ type, name, identity }: Entry["actor"]) => name ?? (type === "reporter" ? identity.id : "Support");
const short = ({ text, approves }: Entry) => (text === undefined ? (approves ? "Approved the answer." : "(no text)") : text.length > 200 ? `${text.slice(0, 200)}…` : text);

function To({ place, here = false, children }: { place: Exclude<Place, { view: "nothing" }>; here?: boolean; children: ReactNode }) {
  return <a href={addressOf(place)} onClick={go} aria-current={here ? "page" : undefined}>{children}</a>;
}

function State({ waitingOn, needsApproval }: { waitingOn: string[]; needsApproval: Entry[] }) {
  const others = waitingOn.filter((who) => who !== "human"); // that one is only ever to approve something
  return (
    <>
      {needsApproval.length > 0 && <span className="now">Needs your approval</span>}
      {(others.length > 0 || waitingOn.length === 0) && <span>Waits on {others.join(", ") || "nobody"}</span>}
    </>
  );
}

/** What was read before stays on the page under this, such as when the connection drops. */
function Sorry({ error }: { error: Error }) {
  const why = error instanceof Refused ? error : new Refused(500, "Something went wrong on this page.");
  return (
    <div role="alert" className="sorry">
      <p>{why.status === 401 ? "You aren't signed in any more." : why.message}</p>
      <p>{why.status === 401 ? <a href={window.location.pathname}>Sign in again</a> : <To place={{ view: "waiting" }}>Back to the threads</To>}</p>
    </div>
  );
}

function When({ at }: { at: Date }) {
  const seconds = Math.max(0, (Date.now() - at.getTime()) / 1000);
  const [size, unit] = seconds < 3600 ? [60, "minute"] as const : seconds < 86_400 ? [3600, "hour"] as const : [86_400, "day"] as const;
  const ago = seconds < 60 ? "just now" : seconds < 7 * 86_400 ? new Intl.RelativeTimeFormat("en").format(-Math.floor(seconds / size), unit) : at.toLocaleDateString(undefined, { dateStyle: "medium" });
  return <time dateTime={at.toISOString()} title={at.toLocaleString(undefined, { dateStyle: "full", timeStyle: "short" })}>{ago}</time>;
}

function useTitle(title: string) {
  useEffect(() => { document.title = `${title} · ask-us`; }, [title]);
}
