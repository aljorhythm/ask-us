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
    after: z.uuid().optional().describe("The last entry you read. Support needs it to answer the reporter, to release, and to say nobody is expected. If something was added since, it's refused as newer_entry."),
    view: z.array(Matcher).min(1).optional().describe('For support: who can view it. Left out, support only. To answer the reporter: [{"type":"reporter"},{"type":"agent support"},{"type":"human support"}].'),
    text: z.string().refine((t) => t.trim() !== "", "it's blank").optional().describe(`At most ${String(longestText)} characters.`),
    refs: z.array(Ref).optional().describe("What it's about, as references into the app. At most 4 KB, together with data."),
    data: z.record(z.string(), z.unknown()).optional().describe("Anything else, kept as it is."),
    release: z.uuid().optional().describe("For a human who may answer: the held entry to let the reporter view, as it is. Goes with id and after, and nothing else."),
    to: z.array(z.string()).optional().describe('Who should act next: "support", "reporter", or anyone on support by name, if they can view this entry. "support" is all of it, agents and humans. Left out, an answer needs nothing back, and an entry between support changes nothing about who is expected. Without an answer, [] says that nothing more is owed. That needs after, and only support that may answer can say it.'),
  })
  .refine((e) => [e.text, e.refs, e.data, e.release, e.to].some((given) => given !== undefined), "send at least one of text, refs, data, release and to")
  .refine((e) => !e.release || [e.text, e.refs, e.data, e.view, e.to].every((given) => given === undefined), "a release goes with id and after, and nothing else")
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
});

/** An entry as it's kept. */
export const Entry = z.object({
  id: z.string(),
  at: z.coerce.date(),
  actor: StoredActor,
  view: z.array(Matcher),
  expected_actors: z.array(Expected),
  tagged: z.array(Expected).nullable(),
  gate: z.object({ passed: z.boolean(), why: z.string().optional() }).nullable(),
  release: z.string().nullable(),
  text: z.string().nullable(),
  refs: z.array(Ref).nullable(),
  data: z.record(z.string(), z.unknown()).nullable(),
});
export type Entry = z.infer<typeof Entry>;

export const Thread = z.object({ id: z.string(), reporter: StoredActor });
export type Thread = z.infer<typeof Thread>;

/** An entry with everything in it, as support is sent it and the app's check is given it. */
export type Shown = Pick<Entry, "id" | "at" | "actor" | "view"> & { to?: string[]; expectedActors: Tagged[]; gate?: { passed: boolean; why?: string | undefined }; release?: string; releasedAt?: Date; released?: Pick<Entry, "actor"> & ForReporter } & ForReporter;
type ForReporter = { text?: string; refs?: z.infer<typeof Ref>[]; data?: Record<string, unknown> };

/** `others` are those its reader can view, to say what a release let out, and that a held one was released. */
export function shown(entry: Entry, others: Entry[]): Shown {
  const { gate, release } = entry;
  const out = others.find((e) => e.id === release);
  const by = others.find((e) => e.release === entry.id);
  return {
    ...forReporter(entry),
    view: entry.view,
    ...(entry.tagged && { to: names(entry.tagged) }),
    expectedActors: entry.expected_actors,
    ...(gate && { gate }),
    ...(by && { releasedAt: by.at }),
    ...(release !== null && { release }),
    ...(out && { released: { actor: out.actor, ...said(out) } }),
  };
}

/** The name someone is tagged by. */
const tag = (m: Tagged) => m.name ?? (m.type === "reporter" ? "reporter" : "support");
const names = (tagged: Tagged[]) => [...new Set(tagged.map(tag))];

const said = ({ text, refs, data }: Entry): ForReporter => ({ ...(text !== null && { text }), ...(refs && { refs }), ...(data && { data }) });

function forReporter(entry: Entry) {
  return { id: entry.id, at: entry.at, actor: entry.actor, ...said(entry) };
}

/** Theirs say who they tagged, and so who has them. */
function toReporter(entry: Entry) {
  return { ...forReporter(entry), ...(entry.actor.type === "reporter" && { to: entry.tagged ? names(entry.tagged) : ["support"] }) };
}

/** An entry as someone is sent it. A reporter isn't told who else can view it, who support tagged, who is expected, or that there is a gate. */
export function sent(entry: Entry, to: Actor, others: Entry[]): ReturnType<typeof toReporter> | Shown {
  return to.type === "reporter" ? toReporter(entry) : shown(entry, others);
}

/** Whose turn it is, as someone is told it, and what is held. A reporter learns only whether someone wrote since they last did. */
export function turn(actors: Tagged[], held: Entry[], last: Entry | undefined, to: Actor): { expectedActors: Tagged[]; held: Shown[] } | { news: boolean } {
  return to.type === "reporter" ? { news: last !== undefined && last.actor.type !== "reporter" } : { expectedActors: actors, held: held.map((e) => shown(e, [])) };
}
