import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";
import { covers, matchesAny, sameIdentity, type Actor, type Match } from "./actor.ts";
import { support } from "./callers.ts";
import { verdict, type Check, type Verdict } from "./check.ts";
import { Entry, Matcher, sent, shown, Thread, turn, type NewEntry } from "./entry.ts";
import { Failure } from "./failure.ts";
import type { Filter } from "./filter.ts";
import { expectedAfter } from "./expected.ts";
import type { Query, Sql } from "./sql.ts";

const reporter: Match = { type: "reporter" };
const everyone: Match[] = [reporter, ...support];

/** Someone reading or writing, and what they may do now. */
export type Someone = { actor: Actor; shows: Match[] };

export async function startThread(sql: Sql, reporter: Someone, entry: NewEntry) {
  return sql.transaction(async (tx) => {
    // Two retries at once: the second waits here, then finds the first's thread.
    await tx.query("SELECT pg_advisory_xact_lock(hashtext($1))", [entry.id]);
    const again = await earlier(tx, reporter.actor, entry);
    if (again) return whole(tx, reporter.actor, again.thread);
    const id = randomUUID();
    await tx.query("INSERT INTO ask_us.threads (id, reporter_id, reporter) VALUES ($1, $2, $3)", [id, reporter.actor.identity.id, JSON.stringify(reporter.actor)]);
    await append(tx, reporter, id, [], entry);
    return whole(tx, reporter.actor, id);
  });
}

export async function addEntry(sql: Sql, writer: Someone, threadId: string, entry: NewEntry, check?: Check) {
  // Before the thread is locked, since it can take a while. What is added meanwhile is found below, by `after`.
  const checked = check && (await ask(sql, writer, threadId, entry, check));
  return sql.transaction(async (tx) => {
    await reach(tx, writer.actor, threadId, "FOR UPDATE"); // one writer at a time, so entries have one order
    const again = await earlier(tx, writer.actor, entry, threadId);
    const log = await readLog(tx, threadId);
    return sent(again?.entry ?? (await append(tx, writer, threadId, log, entry, checked)), writer.actor, log.filter(canView(writer.actor)));
  });
}

/** What the check says of an agent's answer, if it needs one. */
async function ask(sql: Query, writer: Someone, threadId: string, entry: NewEntry, check: Check): Promise<Verdict | undefined> {
  const { reporter } = await reach(sql, writer.actor, threadId);
  if (await earlier(sql, writer.actor, entry, threadId)) return undefined;
  const log = await readLog(sql, threadId);
  if (!decide(writer, log, entry).unchecked) return undefined;
  const { id, text, refs, data } = entry;
  return verdict(check, { id, actor: writer.actor, text, refs, data }, { id: threadId, reporter, log: log.map((e) => shown(e, log)) });
}

export async function readThread(sql: Query, reader: Actor, id: string) {
  await reach(sql, reader, id);
  return whole(sql, reader, id);
}

/** Threads with the first and last entry their reader can view, by the time of that last one, and whether there are more. */
export async function listThreads(sql: Query, reader: Actor, filter: Filter) {
  const viewable = "(ask_us.matches(e.view, $1, $2::jsonb) OR e.actor->'identity' = $2::jsonb OR ($1 = 'reporter' AND e.release IS NOT NULL))";
  // As in heldNow.
  const held = `SELECT to_json(e) FROM ask_us.entries e WHERE e.thread = t.id AND e.gate->>'passed' = 'false' AND ${viewable}
    AND NOT EXISTS (SELECT 1 FROM ask_us.entries h WHERE h.thread = t.id AND h.n > e.n AND h.actor->>'type' = 'human support') ORDER BY e.n`;
  const rows = await sql.query(
    `SELECT t.id, t.reporter, now_.expected_actors, to_json(ARRAY(${held})) AS held, to_json(first_) AS first, to_json(last_) AS last
     FROM ask_us.threads t
     CROSS JOIN LATERAL (SELECT e.expected_actors FROM ask_us.entries e WHERE e.thread = t.id ORDER BY e.n DESC LIMIT 1) now_
     CROSS JOIN LATERAL (SELECT e.* FROM ask_us.entries e WHERE e.thread = t.id AND ${viewable} ORDER BY e.n LIMIT 1) first_
     CROSS JOIN LATERAL (SELECT e.* FROM ask_us.entries e WHERE e.thread = t.id AND ${viewable} ORDER BY e.n DESC LIMIT 1) last_
     WHERE ($3::text IS NULL OR t.reporter_id = $3) AND (NOT $4::boolean OR ask_us.matches(now_.expected_actors, $1, $2::jsonb))
     ORDER BY last_.at ${filter.sortBy === "earliestLastLog" ? "ASC" : "DESC"}, t.id
     LIMIT $5`,
    [reader.type, JSON.stringify(reader.identity), reader.type === "reporter" ? reader.identity.id : (filter.reporter ?? null), filter.expectedActor === "me", filter.limit + 1],
  );
  const Listed = Thread.extend({ expected_actors: z.array(Matcher), held: z.array(Entry), first: Entry, last: Entry });
  const threads = z.array(Listed).parse(rows.slice(0, filter.limit));
  const released = threads.flatMap((t) => [t.first, t.last]).flatMap((e) => e.release ?? []);
  const releasedOnes = released.length > 0 ? z.array(Entry).parse(await sql.query("SELECT * FROM ask_us.entries WHERE id = ANY($1)", [released])) : [];
  const others = releasedOnes.filter(canView(reader));
  return {
    threads: threads.map(({ id, reporter, expected_actors, held, first, last }) => ({
      id,
      reporter,
      ...turn(expected_actors, held, reader),
      first: sent(seenAs(first, reader, releasedOnes), reader, others),
      last: sent(seenAs(last, reader, releasedOnes), reader, others),
    })),
    more: rows.length > filter.limit,
  };
}

export async function forget(sql: Query, reporter: Actor): Promise<void> {
  await sql.query("DELETE FROM ask_us.threads WHERE reporter_id = $1", [reporter.identity.id]);
}

/** The thread, if they can reach it. One that isn't theirs answers the same as one that isn't there. */
async function reach(sql: Query, who: Actor, id: string, lock = ""): Promise<Thread> {
  const rows = z.array(Thread).parse(await sql.query(`SELECT id, reporter FROM ask_us.threads WHERE id = $1 ${lock}`, [id]));
  const thread = rows[0];
  if (!thread || (who.type === "reporter" && !sameIdentity(thread.reporter.identity, who.identity))) throw new Failure("not_found", "There is no such thread.");
  return thread;
}

const canView = (reader: Actor) => (e: Entry) => matchesAny(e.view, reader) || sameIdentity(e.actor.identity, reader.identity);

/** What a release lets out, at the time it did. Anything else is as it was. */
function asReleased(entry: Entry, held: Entry[]): Entry {
  const released = held.find((e) => e.id === entry.release);
  return released ? { ...released, at: entry.at } : entry;
}

const seenAs = (entry: Entry, reader: Actor, held: Entry[]) => (reader.type === "reporter" ? asReleased(entry, held) : entry);

/** The log as someone is sent it. The reporter has what was released in place of its release. */
function seenBy(reader: Actor, log: Entry[]): Entry[] {
  if (reader.type !== "reporter") return log.filter(canView(reader));
  return log.filter((e) => canView(reader)(e) || e.release).map((e) => asReleased(e, log));
}

async function readLog(sql: Query, thread: string): Promise<Entry[]> {
  return z.array(Entry).parse(await sql.query("SELECT * FROM ask_us.entries WHERE thread = $1 ORDER BY n", [thread]));
}

async function whole(sql: Query, reader: Actor, id: string) {
  const { reporter } = await reach(sql, reader, id);
  const log = await readLog(sql, id);
  return { id, reporter, ...turn(log.at(-1)?.expected_actors ?? [], heldNow(log).filter(canView(reader)), reader), log: seenBy(reader, log).map((e, _, seen) => sent(e, reader, seen)) };
}

const hashOf = (thread: string | undefined, entry: NewEntry) => createHash("sha256").update(JSON.stringify([thread ?? "new", entry])).digest("hex");

/** What was kept the first time this entry was sent, if it was: a retry gets the same answer. */
async function earlier(tx: Query, writer: Actor, entry: NewEntry, thread?: string): Promise<{ thread: string; entry: Entry } | undefined> {
  const rows = z.array(Entry.extend({ thread: z.string(), sent: z.string() })).parse(await tx.query("SELECT * FROM ask_us.entries WHERE id = $1", [entry.id]));
  const found = rows[0];
  if (!found) return undefined;
  // Someone else's: nothing is said of it.
  if (!sameIdentity(found.actor.identity, writer.identity)) throw new Failure("id_reused", "This id was used for something else. Make a new one.");
  if (found.sent !== hashOf(thread, entry)) throw new Failure("id_reused", "A message with this id was kept already, and this one differs. If it's the same message, there is nothing more to do. If it's another, make a new id.");
  return { thread: found.thread, entry: Entry.parse(found) };
}

async function append(tx: Query, writer: Someone, thread: string, log: Entry[], entry: NewEntry, checked?: Verdict): Promise<Entry> {
  const { view, gate } = decide(writer, log, entry, checked);
  const held = gate?.passed === false;
  const expectedActors = entry.release ? [reporter] : entry.expectedActors ?? expectedAfter({ writer: writer.actor.type, view, held, before: log.at(-1)?.expected_actors ?? [], staffed: await staffed(tx) });
  const json = (value: unknown) => (value === undefined ? null : JSON.stringify(value));
  const rows = await tx.query(
    `INSERT INTO ask_us.entries (thread, n, id, actor, view, expected_actors, gate, release, text, refs, data, sent)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12) RETURNING *`,
    [thread, log.length + 1, entry.id, json(writer.actor), json(view), json(expectedActors), json(gate), entry.release ?? null, entry.text ?? null, json(entry.refs), json(entry.data), hashOf(log.length ? thread : undefined, entry)],
  );
  return Entry.parse(rows[0]);
}

type Decided = { view: Match[]; gate?: Verdict; /** Held only because no check has passed it. */ unchecked?: boolean };

/** Who can view an entry, and whether an answer goes out or is held for a human. */
function decide(writer: Someone, log: Entry[], entry: NewEntry, checked?: Verdict): Decided {
  const isReporter = (m: Match) => m.type === "reporter";
  const mayAnswer = writer.shows.some(isReporter);
  if (entry.expectedActors && !mayAnswer) throw new Failure("not_allowed", "Only support that may answer the reporter can say that nobody is expected.");
  if (entry.release && !(mayAnswer && writer.actor.type === "human support")) throw new Failure("not_allowed", "Only a human who may answer the reporter can release an answer.");
  if (writer.actor.type === "reporter") return { view: everyone };
  const view = entry.view ?? writer.shows.filter((m) => !isReporter(m));
  const inside = view.filter((m) => !isReporter(m));
  if (!covers(writer.shows, inside)) throw new Failure("not_allowed", "You may not show an entry to everyone in its `view`.");
  if (entry.expectedActors) {
    if (view.some(isReporter)) throw new Failure("invalid", "An entry for the reporter to view expects the reporter: leave `expectedActors` out.");
    if (writer.actor.type === "agent support" && waitsForHuman(log)) throw new Failure("not_allowed", "An answer here is held for a human, who is still expected.");
    hasRead(writer.actor, log, entry);
  }
  if (entry.release) {
    hasRead(writer.actor, log, entry);
    const held = log.find((e) => e.id === entry.release && e.gate?.passed === false && canView(writer.actor)(e));
    if (!held || log.some((e) => e.release === entry.release)) throw new Failure("invalid", "`release` isn't a held entry in this thread, or it's released already.");
    if (log.slice(log.indexOf(held) + 1).some((e) => e.release ?? e.gate?.passed)) throw new Failure("invalid", "The reporter was answered since this was held. Read the thread, and write your own if there is more to say.");
  }
  if (!view.some(isReporter)) return { view };
  hasRead(writer.actor, log, entry);

  if (mayAnswer && writer.actor.type === "human support") return { view, gate: { passed: true } };
  const waits = waitsForHuman(log);
  const unchecked = mayAnswer && !waits;
  if (unchecked && checked?.passed) return { view, gate: { passed: true } };
  const why = !mayAnswer ? "the writer may not answer the reporter" : waits ? "an earlier answer is waiting for a human" : checked ? checked.why : "there is no check";
  // Held for a human, who has to be able to view it.
  const humans: Match[] = [{ type: "human support" }];
  return { view: covers(inside, humans) ? inside : [...inside, ...humans], gate: { passed: false, ...(why ? { why } : {}) }, unchecked };
}

/** Refuses to answer over something, or let go of it, that the writer hasn't read. */
function hasRead(writer: Actor, log: Entry[], entry: NewEntry): void {
  const seen = log.filter(canView(writer));
  if (!entry.after) throw new Failure("invalid", "This needs `after`: the id of the last entry you read.");
  if (!seen.some((e) => e.id === entry.after)) throw new Failure("invalid", "`after` isn't an entry in this thread that you can view.");
  if (seen.at(-1)?.id !== entry.after) throw new Failure("newer_entry", "Something was added since that entry. Read the thread, then write.");
}

/** The answers held since a human on support last wrote. */
const heldNow = (log: Entry[]) => log.slice(log.findLastIndex((e) => e.actor.type === "human support") + 1).filter((e) => e.gate?.passed === false);
const waitsForHuman = (log: Entry[]) => heldNow(log).length > 0;

async function staffed(sql: Query): Promise<{ agents: boolean; humans: boolean }> {
  const types = z.array(z.object({ type: z.string() })).parse(await sql.query("SELECT DISTINCT type FROM ask_us.callers")).map((row) => row.type);
  return { agents: types.includes("agent support"), humans: types.includes("human support") };
}
