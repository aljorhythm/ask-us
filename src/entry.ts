import { z } from "zod";
import type { Actor, Tagged } from "./actor.ts";
import { Failure } from "./failure.ts";

const Identity = z.strictObject({ provider: z.string(), id: z.string() });
export const Matcher = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("reporter") }),
  z.strictObject({ type: z.enum(["agent support", "human support"]), identity: Identity.exactOptional() }),
]);
/** Someone expected to act, as it's kept. The name is for whoever reads it. */
export const Expected = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("reporter") }),
  z.strictObject({ type: z.enum(["agent support", "human support"]), identity: Identity.exactOptional(), name: z.string().exactOptional() }),
]);
export const Ref = z.strictObject({ kind: z.string(), ref: z.string() });

// Postgres refuses both in jsonb. JSON.stringify escapes them, unlike the same six characters typed out, whose backslash is doubled.
const unkeepable = /(?<!\\)(?:\\\\)*\\u(?:0000|d[89a-f])/;

const keepable = (entry: object) => !unkeepable.test(JSON.stringify(entry));

const longestText = 4000;
const mostBeside = 4096; // bytes of refs and data together

/** What a caller sends to add an entry. */
export const NewEntry = z
  .strictObject({
    id: z.uuid({ error: "make up a new UUID for each message" }).describe("Made up by the caller, once for each entry. Send the same one on a retry."),
    after: z.uuid().optional().describe("The last entry you read. Support needs it to answer the reporter, to approve, and to say that nothing more is owed. If something was added since, it's refused as newer_entry."),
    view: z.array(Matcher).min(1).optional().describe('For support: who can view it. Left out, support only. To answer the reporter: [{"type":"reporter"},{"type":"agent support"},{"type":"human support"}].'),
    text: z.string().refine((t) => t.trim() !== "", "it's blank").optional().describe(`At most ${String(longestText)} characters.`),
    refs: z.array(Ref).optional().describe("What it's about, as references into the app. At most 4 KB, together with data."),
    data: z.record(z.string(), z.unknown()).optional().describe("Anything else, kept as it is."),
    approve: z.uuid().optional().describe("For a human who may answer: the answer to let the reporter view, as it is. Goes with id and after, and nothing else."),
    to: z.array(z.string()).optional().describe('Who should act next: "support", "reporter", or anyone on support by name, if they can view this entry. "support" is all of it, agents and humans. Left out, an answer needs nothing back, and an entry between support changes nothing about who the thread waits on. An answer that promises something should tag who has to do it. Without an answer, [] says that nothing more is owed. That needs after, and only support that may answer can say it.'),
  })
  .refine((e) => [e.text, e.refs, e.data, e.approve, e.to].some((given) => given !== undefined), "send at least one of text, refs, data, approve and to")
  .refine((e) => !e.approve || [e.text, e.refs, e.data, e.view, e.to].every((given) => given === undefined), "approve goes with id and after, and nothing else")
  .refine(keepable, "there is a null or half a character in it, which can't be kept");
export type NewEntry = z.infer<typeof NewEntry>;

/** What a reporter can send. They have no say in who views it. */
export const ReportersEntry = z.strictObject({ id: NewEntry.shape.id, text: NewEntry.shape.text, refs: NewEntry.shape.refs, data: NewEntry.shape.data, to: z
    .array(z.string())
    .optional()
    .describe('Who should act next: "support", or someone who answered in this thread, by name. Left out, support. [] when nothing more is needed, such as after a thank you.') })
  .refine((e) => [e.text, e.refs, e.data].some((given) => given !== undefined), "Say something: send text, or refs or data.")
  .refine(keepable, "there is a null or half a character in it, which can't be kept");

const wrong = ({ path, message }: z.core.$ZodIssue) =>
  path[0] === "to" ? 'to: send a list of names, such as ["support"]' : path[0] === "refs" ? 'refs: send a list, each like {"kind": "page", "ref": "https://..."}' : [path.join("."), message].filter(Boolean).join(": ");

export function parseEntry(body: unknown, writer: Actor): NewEntry {
  const parsed = (writer.type === "reporter" ? ReportersEntry : NewEntry).safeParse(body);
  if (!parsed.success) throw new Failure("invalid", [...new Set(parsed.error.issues.map(wrong))].join(". "));
  const { text = "", refs, data } = parsed.data;
  if (text.length > longestText) throw new Failure("too_long", `The text is ${String(text.length)} characters, and the most is ${String(longestText)}. Shorten it.`);
  if (Buffer.byteLength(JSON.stringify([refs, data])) > mostBeside) throw new Failure("too_long", "refs and data are over 4 KB together. Send less, or a reference to it.");
  return parsed.data;
}

export const StoredActor = z.object({
  identity: Identity,
  type: z.enum(["reporter", "agent support", "human support"]),
  name: z.string().exactOptional(),
  role: z.string().exactOptional(),
  ref: z.string().exactOptional(),
  session: z.string().exactOptional(),
});

/** An entry as it's kept. */
export const Entry = z.object({
  id: z.uuid(),
  at: z.coerce.date(),
  actor: StoredActor,
  view: z.array(Matcher),
  expected_actors: z.array(Expected),
  tagged: z.array(Expected).nullable(),
  /** On an answer: whether it went out by itself. If not, it needs approval. */
  gate: z.object({ passed: z.boolean(), why: z.string().optional() }).nullable(),
  /** The answer that this one approves. */
  release: z.uuid().nullable(),
  text: z.string().nullable(),
  refs: z.array(Ref).nullable(),
  data: z.record(z.string(), z.unknown()).nullable(),
});
export type Entry = z.infer<typeof Entry>;

export const ThreadId = z.uuid().brand<"ThreadId">();
export type ThreadId = z.infer<typeof ThreadId>;

/** The session of an agent that works on a thread, while it does. */
const Taken = z.object({ by: StoredActor, until: z.coerce.date() });
export type Taken = z.infer<typeof Taken>;

export const Thread = z.object({ id: ThreadId, reporter: StoredActor, taken: Taken.nullable() });

/** An entry with everything in it, as support is sent it and the app's check is given it. */
export type Shown = Pick<Entry, "id" | "at" | "actor" | "view"> & { to?: string[]; waitingOn: string[]; approval?: Approval; approves?: { id: string; actor?: Actor } & ForReporter } & ForReporter;
/** On an answer that couldn't go out by itself: who can approve it and why it's needed, then who did and when. */
export type Approval = { neededFrom: "human"; why?: string; by?: string; at?: Date };
type ForReporter = { text?: string; refs?: z.infer<typeof Ref>[]; data?: Record<string, unknown> };

/** `others` are those its reader can view, to say what was approved, and by whom. */
export function shown(entry: Entry, others: Entry[]): Shown {
  const { gate, release } = entry;
  const out = others.find((e) => e.id === release);
  const by = others.find((e) => e.release === entry.id);
  return {
    ...forReporter(entry),
    view: entry.view,
    ...(entry.tagged && { to: names(entry.tagged) }),
    waitingOn: waitingOn(entry.expected_actors),
    ...(gate?.passed === false && { approval: { neededFrom: "human", ...(gate.why !== undefined && { why: gate.why }), ...(by && { by: by.actor.name ?? by.actor.type, at: by.at }) } }),
    ...(release !== null && { approves: { id: release, ...(out && { actor: out.actor, ...said(out) }) } }),
  };
}

/** The name someone is tagged by. */
const tag = (m: Tagged) => m.name ?? (m.type === "reporter" ? "reporter" : "support");
const names = (tagged: Tagged[]) => [...new Set(tagged.map(tag))];

/** Who a thread waits on, by the same names. Any human, and no agent, is only ever to approve something. */
function waitingOn(actors: Tagged[]): string[] {
  const agents = actors.some((m) => m.type === "agent support" && !m.identity);
  return [...new Set(actors.map((m) => (m.type === "human support" && !m.identity && !agents ? "human" : tag(m))))];
}

const said = ({ text, refs, data }: Entry): ForReporter => ({ ...(text !== null && { text }), ...(refs && { refs }), ...(data && { data }) });

function forReporter(entry: Entry) {
  return { id: entry.id, at: entry.at, actor: entry.actor, ...said(entry) };
}

/** Theirs say who they tagged, and so who has them. Which session wrote one is for support. */
function toReporter(entry: Entry) {
  const { identity, type, name, role, ref } = entry.actor;
  const actor: Actor = { identity, type, ...(name !== undefined && { name }), ...(role !== undefined && { role }), ...(ref !== undefined && { ref }) };
  return { ...forReporter(entry), actor, ...(entry.actor.type === "reporter" && { to: entry.tagged ? names(entry.tagged) : ["support"] }) };
}

/** An entry as someone is sent it. A reporter isn't told who else can view it, who support tagged, who the thread waits on, or that anything needs approval. */
export function sent(entry: Entry, to: Actor, others: Entry[]): ReturnType<typeof toReporter> | Shown {
  return to.type === "reporter" ? toReporter(entry) : shown(entry, others);
}

/** Who works on a thread now, as support is told it. */
export const working = (taken: Taken | null, to: Actor): { taken?: { by: string; session?: string; until: Date } } =>
  taken && to.type !== "reporter" ? { taken: { by: taken.by.name ?? taken.by.type, ...(taken.by.session !== undefined && { session: taken.by.session }), until: taken.until } } : {};

/** Who a thread waits on, as someone is told it, and what needs approval. A reporter learns only whether someone wrote since they last did. */
export function turn(actors: Tagged[], held: Entry[], last: Entry | undefined, to: Actor): { waitingOn: string[]; needsApproval: Shown[] } | { news: boolean } {
  return to.type === "reporter" ? { news: last !== undefined && last.actor.type !== "reporter" } : { waitingOn: waitingOn(actors), needsApproval: held.map((e) => shown(e, [])) };
}
