import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";
import { covers, matchesAny, sameIdentity, type Actor, type Match, type Tagged } from "./actor.ts";
import { support, type Reaches } from "./callers.ts";
import { verdict, type Check, type Verdict } from "./check.ts";
import { Entry, Expected, Matcher, sent, shown, Thread, ThreadId, turn, working, type NewEntry } from "./entry.ts";
import { Failure } from "./failure.ts";
import type { Filter } from "./filter.ts";
import { expectedAfter, support as all } from "./expected.ts";
import type { Query, Sql } from "./sql.ts";

const reporter: Match = { type: "reporter" };
const everyone: Match[] = [reporter, ...support];

/** Someone reading or writing, and what they may do now. */
export type Someone = { actor: Actor; shows: Match[]; /** Support's only. */ reaches?: Reaches };

/**
 * A thread that someone was let into. Only `reach` makes one, and nothing here reads or writes a thread without it, so the question of who may
 * can't be forgotten.
 */
const Reached = Thread.brand<"Reached">();
type Reached = z.infer<typeof Reached>;

export async function startThread(sql: Sql, reporter: Someone, entry: NewEntry) {
  return sql.transaction(async (tx) => {
    // Two retries at once: the second waits here, then finds the first's thread.
    await tx.query("SELECT pg_advisory_xact_lock(hashtext($1))", [entry.id]);
    const again = await earlier(tx, reporter.actor, entry);
    if (again) return whole(tx, reporter, await reach(tx, reporter, again.thread));
    const id = ThreadId.parse(randomUUID());
    await tx.query("INSERT INTO ask_us.threads (id, reporter_id, reporter) VALUES ($1, $2, $3)", [id, reporter.actor.identity.id, JSON.stringify(reporter.actor)]);
    const thread = await reach(tx, reporter, id);
    await append(tx, reporter, thread, [], entry);
    return whole(tx, reporter, thread);
  });
}

export async function addEntry(sql: Sql, writer: Someone, id: ThreadId, entry: NewEntry, check?: Check) {
  // Before the thread is locked, since it can take a while. What is added meanwhile is found below, by `after`.
  const checked = check && (await ask(sql, writer, id, entry, check));
  return sql.transaction(async (tx) => {
    const thread = await reach(tx, writer, id, "FOR UPDATE"); // one writer at a time, so entries have one order
    const again = await earlier(tx, writer.actor, entry, thread);
    if (!again) turnAway(writer.actor, thread);
    const log = await readLog(tx, thread);
    const kept = again?.entry ?? (await append(tx, writer, thread, log, entry, checked));
    if (!again) await hold(tx, writer.actor, thread, kept.expected_actors);
    return { entry: sent(kept, writer.actor, log.filter(canView(writer.actor))), ...(writer.actor.type === "reporter" && { since: sinceTheirs(writer.actor, log, kept) }) };
  });
}

/** What the check says of an agent's answer, if it needs one. */
async function ask(sql: Query, writer: Someone, id: ThreadId, entry: NewEntry, check: Check): Promise<Verdict | undefined> {
  const thread = await reach(sql, writer, id);
  if (await earlier(sql, writer.actor, entry, thread)) return undefined;
  turnAway(writer.actor, thread);
  const log = await readLog(sql, thread);
  if (!decide(writer, log, entry, await tagged(sql, writer.actor, log, entry)).unchecked) return undefined;
  const { text, refs, data } = entry;
  return verdict(check, { id: entry.id, actor: writer.actor, text, refs, data }, { id: thread.id, reporter: thread.reporter, log: log.map((e) => shown(e, log)) });
}

export async function readThread(sql: Query, reader: Someone, id: ThreadId) {
  const thread = await reach(sql, reader, id);
  const { taken } = thread;
  if (!taken || !isSession(reader.actor, taken.by)) return whole(sql, reader, thread);
  await give(sql, reader.actor, id);
  return whole(sql, reader, await reach(sql, reader, id));
}

const atATime = "5 minutes";
/** Who works on a thread `t`, if someone still does. */
const takenNow = "CASE WHEN t.taken_until > now() THEN jsonb_build_object('by', t.taken_by, 'until', t.taken_until) END AS taken";

/** The same session of the same agent. One that doesn't say which it is, is never the same as another. */
const isSession = (a: Actor, b: Actor) => sameIdentity(a.identity, b.identity) && a.session !== undefined && a.session === b.session;

/** A thread that waits on the agent, for this session alone: the one it has already, or else the longest wait of those nobody has. */
export async function takeNext(sql: Sql, agent: Someone) {
  const { actor, reaches } = agent;
  if (actor.type !== "agent support") throw new Failure("not_allowed", "Only an agent on support takes a thread. A human can write in any they reach.");
  const { session } = actor;
  if (session === undefined) throw new Failure("invalid", "Say which session this is: Ask-Us-Session: <what your harness calls it>. Without it, another could do the same work.");
  return sql.transaction(async (tx) => {
    // The same session asking twice at once: the second waits here, and gets what the first got.
    await tx.query("SELECT pg_advisory_xact_lock(hashtext($1))", [JSON.stringify([actor.identity, session])]);
    for (;;) {
      const [found] = z.array(z.object({ id: ThreadId })).parse(await tx.query(
        `SELECT t.id FROM ask_us.threads t
         CROSS JOIN LATERAL (SELECT e.expected_actors, e.at FROM ask_us.entries e WHERE e.thread = t.id ORDER BY e.n DESC LIMIT 1) now_
         CROSS JOIN LATERAL (SELECT t.taken_until > now() AS taken, t.taken_by->'identity' = $2::jsonb AND t.taken_by->>'session' = $3 AS theirs) has
         WHERE ask_us.matches(now_.expected_actors, $1, $2::jsonb) AND (has.taken IS NOT TRUE OR has.theirs)
           AND ($4::jsonb IS NULL OR ${everWaitedOn("t.id", "$4")})
         ORDER BY (has.taken AND has.theirs) IS TRUE DESC, now_.at, t.id
         LIMIT 1 FOR UPDATE OF t SKIP LOCKED`,
        [actor.type, JSON.stringify(actor.identity), session, reaches === "all" ? null : byName(actor)],
      ));
      if (!found) return null;
      // Someone may have answered between finding it and locking it. It's locked now, so what is read here stays so.
      const log = await readLog(tx, await reach(tx, agent, found.id));
      if (!matchesAny(log.at(-1)?.expected_actors ?? [], actor)) continue;
      await give(tx, actor, found.id);
      return whole(tx, agent, await reach(tx, agent, found.id));
    }
  });
}

async function give(sql: Query, to: Actor, id: ThreadId): Promise<void> {
  await sql.query(`UPDATE ask_us.threads SET taken_by = $2, taken_until = now() + interval '${atATime}' WHERE id = $1`, [id, JSON.stringify(to)]);
}

/** Another agent works on it, or another session of this one. Humans and the reporter can always write. */
function turnAway(writer: Actor, { taken }: Reached): void {
  if (writer.type !== "agent support" || !taken || isSession(writer, taken.by)) return;
  throw new Failure("taken", `${taken.by.name ?? "An agent"} is working on this thread in another session, until ${taken.until.toISOString()} at least. Take another: POST /threads/next.`, taken.until);
}

/** After an entry: whoever has the thread keeps it as long as it waits on them, with their time started again if the entry is theirs. */
async function hold(tx: Query, writer: Actor, { id, taken }: Reached, expected: Tagged[]): Promise<void> {
  if (!taken) return;
  if (!matchesAny(expected, taken.by)) await tx.query("UPDATE ask_us.threads SET taken_by = NULL, taken_until = NULL WHERE id = $1", [id]);
  else if (isSession(writer, taken.by)) await give(tx, writer, id);
}

/** Threads with the first and last entry their reader can view that says something, by the time of the last, and whether there are more. */
export async function listThreads(sql: Query, { actor: reader, reaches }: Someone, filter: Filter) {
  const viewable = "(ask_us.matches(e.view, $1, $2::jsonb) OR e.actor->'identity' = $2::jsonb OR ($1 = 'reporter' AND e.release IS NOT NULL))";
  // Not one that only says who is expected: it would hide what was said last.
  const saysSomething = "(e.text IS NOT NULL OR e.refs IS NOT NULL OR e.data IS NOT NULL OR e.release IS NOT NULL)";
  // As in heldNow.
  const held = `SELECT to_json(e) FROM ask_us.entries e WHERE e.thread = t.id AND e.gate->>'passed' = 'false' AND ${viewable}
    AND NOT EXISTS (SELECT 1 FROM ask_us.entries h WHERE h.thread = t.id AND h.n > e.n AND h.actor->>'type' = 'human support') ORDER BY e.n`;
  const on = filter.waitingOn === undefined || filter.waitingOn === "me" ? null : await named(sql, filter.waitingOn);
  const rows = await sql.query(
    `SELECT t.id, t.reporter, ${takenNow}, now_.expected_actors, (SELECT count(*)::int FROM ask_us.entries e WHERE e.thread = t.id AND ${viewable}) AS messages, to_json(ARRAY(${held})) AS held, to_json(first_) AS first, to_json(last_) AS last
     FROM ask_us.threads t
     CROSS JOIN LATERAL (SELECT e.expected_actors FROM ask_us.entries e WHERE e.thread = t.id ORDER BY e.n DESC LIMIT 1) now_
     CROSS JOIN LATERAL (SELECT e.* FROM ask_us.entries e WHERE e.thread = t.id AND ${viewable} ORDER BY e.n LIMIT 1) first_
     CROSS JOIN LATERAL (SELECT e.* FROM ask_us.entries e WHERE e.thread = t.id AND ${viewable} AND ${saysSomething} ORDER BY e.n DESC LIMIT 1) last_
     WHERE ($3::text IS NULL OR t.reporter_id = $3) AND (NOT $4::boolean OR ask_us.matches(now_.expected_actors, $1, $2::jsonb))
       AND ($7::jsonb IS NULL OR now_.expected_actors @> $7::jsonb)
       AND ($8::jsonb IS NULL OR ${everWaitedOn("t.id", "$8")})
       AND (NOT $6::boolean OR last_.actor->>'type' <> 'reporter')
     ORDER BY last_.at ${filter.sortBy === "earliestLastLog" ? "ASC" : "DESC"}, t.id
     LIMIT $5`,
    [reader.type, JSON.stringify(reader.identity), reader.type === "reporter" ? reader.identity.id : (filter.reporter ?? null), filter.waitingOn === "me", filter.limit + 1, filter.news === "true", on && JSON.stringify(on), reader.type === "reporter" || reaches === "all" ? null : byName(reader)],
  );
  const Listed = Thread.extend({ expected_actors: z.array(Expected), held: z.array(Entry), messages: z.number(), first: Entry, last: Entry });
  const threads = z.array(Listed).parse(rows.slice(0, filter.limit));
  const released = threads.flatMap((t) => [t.first, t.last]).flatMap((e) => e.release ?? []);
  const releasedOnes = released.length > 0 ? z.array(Entry).parse(await sql.query("SELECT * FROM ask_us.entries WHERE id = ANY($1)", [released])) : [];
  const others = releasedOnes.filter(canView(reader));
  return {
    threads: threads.map(({ id, reporter, taken, expected_actors, held, messages, first, last }) => ({
      id,
      reporter,
      ...turn(expected_actors, held, last, reader),
      ...working(taken, reader),
      messages,
      first: sent(seenAs(first, reader, releasedOnes), reader, others),
      last: sent(seenAs(last, reader, releasedOnes), reader, others),
    })),
    more: rows.length > filter.limit,
  };
}

export async function forget(sql: Query, reporter: Actor): Promise<void> {
  await sql.query("DELETE FROM ask_us.threads WHERE reporter_id = $1", [reporter.identity.id]);
}

/** Whether a thread ever waited on someone by name: that lets them in, for good. Each entry has who it waited on after it. */
const everWaitedOn = (thread: string, whom: string) => `EXISTS (SELECT 1 FROM ask_us.entries e WHERE e.thread = ${thread} AND e.expected_actors @> ${whom}::jsonb)`;
const byName = ({ identity }: Actor) => JSON.stringify([{ identity }]);

/** The thread, if they can reach it. One that they can't answers the same as one that isn't there. */
async function reach(sql: Query, { actor: who, reaches }: Someone, id: ThreadId, lock: "" | "FOR UPDATE" = ""): Promise<Reached> {
  const rows = z.array(Reached).parse(await sql.query(`SELECT t.id, t.reporter, ${takenNow} FROM ask_us.threads t WHERE t.id = $1 ${lock}`, [id]));
  const thread = rows[0];
  const theirs = async () => (who.type === "reporter" ? thread && sameIdentity(thread.reporter.identity, who.identity) : reaches === "all" || (await sql.query(`SELECT 1 WHERE ${everWaitedOn("$1", "$2")}`, [id, byName(who)])).length > 0);
  if (!thread || !(await theirs())) throw new Failure("not_found", "There is no such thread.");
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

/** What the others wrote since the reporter's message before this one, which they may not have read. */
function sinceTheirs(reporter: Actor, log: Entry[], kept: Entry) {
  const at = log.findIndex((e) => e.id === kept.id);
  const before = seenBy(reporter, at < 0 ? log : log.slice(0, at));
  return before.slice(before.findLastIndex((e) => e.actor.type === "reporter") + 1).map((e) => sent(e, reporter, []));
}

async function readLog(sql: Query, { id }: Reached): Promise<Entry[]> {
  return z.array(Entry).parse(await sql.query("SELECT * FROM ask_us.entries WHERE thread = $1 ORDER BY n", [id]));
}

async function whole(sql: Query, { actor: reader }: Someone, thread: Reached) {
  const { id, reporter, taken } = thread;
  const log = await readLog(sql, thread);
  const theirs = seenBy(reader, log);
  return { id, reporter, ...turn(log.at(-1)?.expected_actors ?? [], heldNow(log).filter(canView(reader)), theirs.at(-1), reader), ...working(taken, reader), log: theirs.map((e, _, seen) => sent(e, reader, seen)) };
}

const hashOf = (thread: string | undefined, entry: NewEntry) => createHash("sha256").update(JSON.stringify([thread ?? "new", entry])).digest("hex");

/** What was kept the first time this entry was sent, if it was: a retry gets the same answer. */
async function earlier(tx: Query, writer: Actor, entry: NewEntry, thread?: Reached): Promise<{ thread: ThreadId; entry: Entry } | undefined> {
  const rows = z.array(Entry.extend({ thread: ThreadId, n: z.number(), sent: z.string() })).parse(await tx.query("SELECT * FROM ask_us.entries WHERE id = $1", [entry.id]));
  const found = rows[0];
  if (!found) return undefined;
  // Someone else's: nothing is said of it.
  if (!sameIdentity(found.actor.identity, writer.identity)) throw new Failure("id_reused", "This id was used for something else. Make a new one.");
  // Sent to start a thread, only an entry that started one is the same message.
  if (thread === undefined ? found.n !== 1 : found.thread !== thread.id) throw new Failure("id_reused", `A message with this id was kept in another thread, ${found.thread}, and not here. To say it here too, make a new id.`);
  if (found.sent !== hashOf(thread?.id, entry)) throw new Failure("id_reused", "A message with this id was kept already, and this one differs, so nothing changed. If it says the same, there is nothing more to do. To say something else, or to tag someone, make a new id.");
  return { thread: found.thread, entry: Entry.parse(found) };
}

async function append(tx: Query, writer: Someone, { id: thread }: Reached, log: Entry[], entry: NewEntry, checked?: Verdict): Promise<Entry> {
  const to = await tagged(tx, writer.actor, log, entry);
  const { view, gate } = decide(writer, log, entry, to, checked);
  const held = gate?.passed === false;
  const released = log.find((e) => e.id === entry.approve);
  const what = writer.actor.type === "reporter" ? "message" : held ? "held" : released || view.some((m) => m.type === "reporter") ? "answer" : "note";
  const waiting = held || (writer.actor.type !== "human support" && waitsForHuman(log));
  const expectedActors = expectedAfter({ writer: writer.actor, what, to: released ? (released.tagged ?? undefined) : to, before: log.at(-1)?.expected_actors ?? [], waiting });
  const json = (value: unknown) => (value === undefined ? null : JSON.stringify(value));
  const rows = await tx.query(
    `INSERT INTO ask_us.entries (thread, n, id, actor, view, expected_actors, gate, release, text, refs, data, sent, tagged)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13) RETURNING *`,
    [thread, log.length + 1, entry.id, json(writer.actor), json(view), json(expectedActors), json(gate), entry.approve ?? null, entry.text ?? null, json(entry.refs), json(entry.data), hashOf(log.length ? thread : undefined, entry), json(to)],
  );
  return Entry.parse(rows[0]);
}

/** Who the entry tags, by the names its writer may use: a reporter those who answered them here, and support everyone on support. */
async function tagged(sql: Query, writer: Actor, log: Entry[], { to }: NewEntry): Promise<Tagged[] | undefined> {
  // An answer to whoever asked, and not to all of support.
  if (!to) return writer.type === "reporter" ? askers(seenBy(writer, log)) : undefined;
  const can = new Map<string, Tagged[]>([["support", all]]);
  if (writer.type === "reporter") for (const { actor } of seenBy(writer, log)) if (actor.type !== "reporter" && actor.name !== undefined) can.set(actor.name, [{ type: actor.type, identity: actor.identity, name: actor.name }]);
  if (writer.type !== "reporter") {
    can.set("reporter", [{ type: "reporter" }]);
    for (const { id, type, name } of await onSupport(sql)) can.set(name, [{ type, identity: { provider: "ask-us", id }, name }]);
  }
  return to.flatMap((name) => {
    const who = can.get(name);
    if (!who) throw new Failure("invalid", `to: the names you can tag here are ${[...can.keys()].map((n) => JSON.stringify(n)).join(", ")}.`);
    return who;
  });
}

/** Whoever on support asked the reporter for something since the reporter last wrote, or else all of support. */
function askers(seen: Entry[]): Tagged[] {
  const since = seen.slice(seen.findLastIndex((e) => e.actor.type === "reporter") + 1);
  const asked = since.filter((e) => e.tagged?.some((m) => m.type === "reporter")).map((e) => e.actor);
  return asked.length === 0 ? all : asked.flatMap(({ type, identity, name }) => (type === "reporter" || name === undefined ? [] : [{ type, identity, name }]));
}

/** Who a list is asked for by name, as it's kept: the reporter of a thread, or one of support. */
async function named(sql: Query, name: string): Promise<Tagged[]> {
  if (name === "reporter") return [{ type: "reporter" }];
  const everyone = await onSupport(sql);
  const one = everyone.find((who) => who.name === name);
  if (!one) throw new Failure("invalid", `waitingOn: use me, reporter, or a name on support: ${everyone.map((who) => who.name).join(", ")}.`);
  return [{ type: one.type, identity: { provider: "ask-us", id: one.id } }];
}

type Decided = { view: Match[]; gate?: Verdict; /** Held only because no check has passed it. */ unchecked?: boolean };

/** Who can view an entry, and whether an answer goes out or is held for a human. */
function decide(writer: Someone, log: Entry[], entry: NewEntry, to?: Tagged[], checked?: Verdict): Decided {
  const isReporter = (m: Match) => m.type === "reporter";
  const mayAnswer = writer.shows.some(isReporter);
  if (entry.approve && !(mayAnswer && writer.actor.type === "human support")) throw new Failure("not_allowed", "Only a human who may answer the reporter can approve an answer.");
  if (writer.actor.type === "reporter") {
    if (to?.length === 0 && log.length === 0) throw new Failure("invalid", "A new thread needs someone to act: leave `to` out, and it goes to support.");
    return { view: everyone };
  }
  const view = entry.view ?? writer.shows.filter((m) => !isReporter(m));
  const inside = view.filter((m) => !isReporter(m));
  if (!covers(writer.shows, inside)) throw new Failure("not_allowed", "You may not show an entry to everyone in its `view`.");
  if (to && !covers(view, to)) throw new Failure("not_allowed", "You can only tag someone who can view the entry.");
  if (to?.length === 0 && !view.some(isReporter)) {
    if (!mayAnswer) throw new Failure("not_allowed", "Only support that may answer the reporter can say that nothing more is owed.");
    hasRead(writer.actor, log, entry);
  }
  if (entry.approve) {
    hasRead(writer.actor, log, entry);
    const held = log.find((e) => e.id === entry.approve && e.gate?.passed === false && canView(writer.actor)(e));
    if (!held || log.some((e) => e.release === entry.approve)) throw new Failure("invalid", "`approve` isn't an answer in this thread that needs approval, or it's approved already.");
    if (log.slice(log.indexOf(held) + 1).some((e) => e.release ?? e.gate?.passed)) throw new Failure("invalid", "The reporter was answered since this was written. Read the thread, and write your own if there is more to say.");
  }
  if (!view.some(isReporter)) return { view };
  hasRead(writer.actor, log, entry);

  if (mayAnswer && writer.actor.type === "human support") return { view, gate: { passed: true } };
  const waits = waitsForHuman(log);
  const unchecked = mayAnswer && !waits;
  if (unchecked && checked?.passed) return { view, gate: { passed: true } };
  const why = !mayAnswer ? "the writer may not answer the reporter" : waits ? "an earlier answer waits for approval" : checked ? checked.why : "the app has no check for agents' answers yet";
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

const OnSupport = z.object({ id: z.uuid(), type: z.enum(["agent support", "human support"]), name: z.string(), shows: z.array(Matcher), reaches: z.enum(["all", "tagged"]) });
const onSupport = async (sql: Query) => z.array(OnSupport).parse(await sql.query("SELECT id, type, name, shows, reaches FROM ask_us.callers WHERE type <> 'app' ORDER BY name"));

/** Who is on support, to tag by name. */
export async function listSupport(sql: Query, reader: Actor) {
  if (reader.type === "reporter") throw new Failure("not_allowed", "Only support can ask who is on support.");
  return (await onSupport(sql)).map(({ name, type, shows, reaches }) => ({ name, type, mayAnswer: shows.some((m) => m.type === "reporter"), reaches }));
}
