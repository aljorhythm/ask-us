// Where someone on support reads what people wrote, and answers. React writes every text as text, so nothing in one can run.
import { QueryClient, QueryClientProvider, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useId, useState, type ReactNode } from "react";
import type { Entry, Listed, Whole } from "../src/support-reads.ts";
import { me, Refused, thread, threads, write, type Show, type Written } from "./api.ts";
import { addressOf, go, usePlace, type Place } from "./place.ts";

/** How often it looks for something new while it's open: milliseconds. Not while its tab is hidden, and at once when that's opened again. */
const every = 15_000;

export function Inbox() {
  const [client] = useState(() => new QueryClient({ defaultOptions: { queries: { refetchInterval: every, refetchOnWindowFocus: "always", retry: false } } }));
  return <QueryClientProvider client={client}><Page /></QueryClientProvider>;
}

const useWho = () => useQuery({ queryKey: ["me"], queryFn: me, refetchInterval: false });

function Page() {
  const place = usePlace();
  const who = useWho();
  return (
    <main>
      <nav>
        <To place={{ view: "waiting" }}>{who.data?.icon && <img src={who.data.icon} width="28" height="28" alt="" />}{who.data ? `${who.data.app} support` : "Support"}</To>
        {who.data && <span>{who.data.name}</span>}
        {who.data?.signOut && <form method="post" action={who.data.signOut}><button>Sign out</button></form>}
      </nav>
      {place.view === "nothing" ? <Sorry error={new Refused(404, "There is nothing at this address.")} />
        : place.view === "thread" ? <Thread key={place.id} id={place.id} /> : <Threads show={place.view} />}
      <footer><a href="https://github.com/aljorhythm/ask-us/blob/main/docs/words.md" target="_blank" rel="noreferrer">What these words mean</a></footer>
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
      <p className="marks"><State waitingOn={waitingOn} needsApproval={needsApproval} reporter={reporter} /><span>{messages} {messages === 1 ? "message" : "messages"}</span></p>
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
  const last = log.at(-1)?.id;
  return (
    <>
      <h1>From {called(reporter)}</h1>
      <p className="marks"><State waitingOn={waitingOn} needsApproval={needsApproval} reporter={reporter} />{taken && <span>{taken.by} is working on it</span>}{reporter.name === undefined && <span>Their id: {reporter.identity.id}</span>}</p>
      <ol className="log">{log.map((entry) => {
        const waits = needsApproval.some((e) => e.id === entry.id);
        return <Said key={entry.id} entry={entry} waits={waits}>{waits && last !== undefined && <Approve thread={id} answer={entry.id} after={last} to={called(reporter)} />}</Said>;
      })}</ol>
      {last !== undefined && <Answer thread={id} log={log} after={last} to={called(reporter)} instead={needsApproval.length > 0} />}
    </>
  );
}

function Said({ entry: { at, actor, view, text, refs, data, to, approval, approves }, waits, children }: { entry: Entry; waits: boolean; children: ReactNode }) {
  if (approves) return <li className="event">{called(actor)} approved the answer<When at={at} /></li>;
  const theirs = actor.type === "reporter";
  const note = !theirs && !approval && !view.some((v) => v.type === "reporter");
  const marks = [
    ...(note ? ["Only support sees this"] : []),
    ...(waits ? [`Not sent yet. A human has to approve it${approval?.why ? `, because ${approval.why}` : ""}`] : approval ? [approval.by === undefined ? "Never sent: a human wrote after it instead" : `Approved by ${approval.by}`] : []),
    ...(to?.length && !theirs ? [`Asked ${to.join(" and ")} to act`] : []),
  ];
  return (
    <li className={theirs ? "them" : note ? "note" : waits ? "held" : "us"}>
      <p className="top"><strong>{called(actor)}</strong>{actor.type === "agent support" && <span>agent</span>}<When at={at} /></p>
      {text !== undefined && <p className="text">{text}</p>}
      {refs?.length ? <p className="about">About: {refs.map((r) => `${r.kind} ${r.ref}`).join(", ")}</p> : null}
      {data && <pre>{JSON.stringify(data, null, 2)}</pre>}
      {marks.length > 0 && <p className="marks">{marks.map((m) => <span key={m}>{m}</span>)}</p>}
      {children}
    </li>
  );
}

// ── answering ────────────────────────────────────────────────────────────────────────────────────────────────────────

/** Sends it, and then reads the thread again, whether that worked or not: what it shows then is what was kept. */
function useWrite(thread: string) {
  const client = useQueryClient();
  // "always": one pressed while offline fails now, and isn't sent by itself later, when they've moved on.
  return useMutation({ networkMode: "always", mutationFn: (written: Written) => write(thread, written), onSettled: () => client.invalidateQueries() });
}

function Approve({ thread, answer, after, to }: { thread: string; answer: string; after: string; to: string }) {
  const [id] = useState(() => crypto.randomUUID());
  const { mutate, isPending, error } = useWrite(thread);
  return (
    <div className="act">
      <button className="go" disabled={isPending} onClick={() => { mutate({ id, after, approve: answer }); }}>{isPending ? "Sending…" : `Approve and send to ${to}`}</button>
      {error && <NotSent error={error} />}
    </div>
  );
}

/** What they're writing. Its id stays the same until it was kept, and `began` is the last entry there was when they began. */
const blank = (): { id: string; text: string; began?: string | undefined } => ({ id: crypto.randomUUID(), text: "" });
const most = 4000; // characters, as ask-us takes them

function Answer({ thread, log, after, to, instead }: { thread: string; log: Entry[]; after: string; to: string; instead: boolean }) {
  const field = useId();
  const [draft, setDraft] = useState(blank);
  const [arrived, setArrived] = useState(false);
  const { mutate, isPending, error, reset } = useWrite(thread);
  const done = () => { setDraft(blank()); setArrived(false); };

  // It was kept, though we never heard: the thread has it. If they changed it since, what's here now is another message.
  const kept = isPending ? undefined : log.find((e) => e.id === draft.id);
  useEffect(() => {
    if (!kept) return;
    reset();
    if (kept.text === draft.text) done();
    else { setDraft({ ...draft, id: crypto.randomUUID() }); setArrived(true); }
  }, [kept, draft, reset]);

  const over = draft.text.length - most;
  const newer = draft.text !== "" && draft.began !== after;
  return (
    <form className="answer" onSubmit={(event) => { event.preventDefault(); mutate({ id: draft.id, after, text: draft.text }, { onSuccess: done }); }}>
      <label htmlFor={field}>Answer {to}{instead && " yourself instead"}</label>
      <textarea id={field} rows={4} value={draft.text} readOnly={isPending} onChange={({ target }) => { setDraft({ ...draft, text: target.value, began: draft.text === "" ? after : draft.began }); }} />
      {error ? <NotSent error={error} /> : arrived ? <p role="alert" className="sorry">What you sent before did arrive: it's above. What's here now goes as another message.</p>
        : newer && <p role="status" className="sorry">Something came in while you were writing. Read it above first.</p>}
      <p className="act">
        <button className="go" disabled={isPending || over > 0 || draft.text.trim() === ""}>{isPending ? "Sending…" : `Send to ${to}`}</button>
        <span>{over > 0 ? `${String(over)} characters too long` : "It goes to them at once, and can't be taken back."}</span>
      </p>
    </form>
  );
}

function NotSent({ error }: { error: Error }) {
  const why = error instanceof Refused ? error : new Refused(500, "");
  return (
    <p role="alert" className="sorry">
      {why.status === 401 ? <>Not sent: you aren't signed in any more. <a href={window.location.pathname} target="_blank">Sign in again</a>, then come back here and press it again.</>
        : why.status === 0 || why.status >= 500 ? "We didn't hear back, so it may not have arrived. Press it again: it's never sent twice."
        : why.code === "newer_entry" ? "Not sent. Something was added meanwhile: read it above, and press it again if you still want to."
        : `Not sent. ${why.message}`}
    </p>
  );
}

// ── parts of both ────────────────────────────────────────────────────────────────────────────────────────────────────

/** With no name, the end of their id: ids often begin alike. */
const called = ({ type, name, identity }: Entry["actor"]) => name ?? (type === "reporter" ? `User ${identity.id.length > 10 ? `…${identity.id.slice(-6)}` : identity.id}` : "Support");
const short = ({ text, approves }: Entry) => (text === undefined ? (approves ? "Approved the answer." : "(no text)") : text.length > 200 ? `${text.slice(0, 200)}…` : text);

function To({ place, here = false, children }: { place: Exclude<Place, { view: "nothing" }>; here?: boolean; children: ReactNode }) {
  return <a href={addressOf(place)} onClick={go} aria-current={here ? "page" : undefined}>{children}</a>;
}

function State({ waitingOn, needsApproval, reporter }: { waitingOn: string[]; needsApproval: Entry[]; reporter: Entry["actor"] }) {
  const others = waitingOn.filter((who) => who !== "human" && who !== "support") // said by what they have to do: approve something, and answer
    .map((who) => (who === "reporter" ? called(reporter) : who));
  return (
    <>
      {needsApproval.length > 0 && <span className="now">Needs your approval</span>}
      {waitingOn.includes("support") && <span className="now">Needs an answer</span>}
      {(others.length > 0 || waitingOn.length === 0) && <span>{others.length > 0 ? `Waiting for ${others.join(" and ")}` : "Nothing left to do"}</span>}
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
  const app = useWho().data?.app;
  useEffect(() => { document.title = app === undefined ? title : `${title} · ${app}`; }, [title, app]);
}
