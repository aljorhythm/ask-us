import { z } from "zod";
import type { Actor, Match } from "./actor.ts";
import { Failure } from "./failure.ts";

const Identity = z.strictObject({ provider: z.string(), id: z.string() });
export const Matcher = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("reporter") }),
  z.strictObject({ type: z.enum(["agent support", "human support"]), identity: Identity.exactOptional() }),
]);
const Ref = z.strictObject({ kind: z.string(), ref: z.string() });

// Postgres refuses both in jsonb. JSON.stringify escapes them, unlike the same six characters typed out, whose backslash is doubled.
const unkeepable = /(?<!\\)(?:\\\\)*\\u(?:0000|d[89a-f])/;

/** What a caller sends to add an entry. */
const NewEntry = z
  .strictObject({
    id: z.uuid(),
    after: z.uuid().optional(),
    view: z.array(Matcher).min(1).optional(),
    text: z.string().min(1).optional(),
    refs: z.array(Ref).optional(),
    data: z.record(z.string(), z.unknown()).optional(),
    expectedActors: z.array(Matcher).max(0, "it can only be empty, for nobody. Otherwise leave it out, and it's worked out").optional(),
  })
  .refine((e) => [e.text, e.refs, e.data, e.expectedActors].some((given) => given !== undefined), "send at least one of text, refs, data and an empty expectedActors")
  .refine((e) => !unkeepable.test(JSON.stringify(e)), "there is a null or half a character in it, which can't be kept");
export type NewEntry = z.infer<typeof NewEntry>;

const longestText = 4000;
const mostBeside = 4096; // bytes of refs and data together

export function parseEntry(body: unknown): NewEntry {
  const parsed = NewEntry.safeParse(body);
  if (!parsed.success) throw new Failure("invalid", parsed.error.issues.map((i) => [i.path.join("."), i.message].filter(Boolean).join(": ")).join(". "));
  const { text = "", refs, data } = parsed.data;
  if (text.length > longestText) throw new Failure("too_long", `The text is ${String(text.length)} characters, and the most is ${String(longestText)}. Shorten it.`);
  if (Buffer.byteLength(JSON.stringify([refs, data])) > mostBeside) throw new Failure("too_long", "refs and data are over 4 KB together. Send less, or a reference to it.");
  return parsed.data;
}

const StoredActor = z.object({
  identity: Identity,
  type: z.enum(["reporter", "agent support", "human support"]),
  name: z.string().exactOptional(),
  role: z.string().exactOptional(),
});

/** An entry as it's kept. */
export const Entry = z.object({
  id: z.string(),
  at: z.coerce.date(),
  actor: StoredActor,
  view: z.array(Matcher),
  expected_actors: z.array(Matcher),
  gate: z.object({ passed: z.boolean(), why: z.string().optional() }).nullable(),
  text: z.string().nullable(),
  refs: z.array(Ref).nullable(),
  data: z.record(z.string(), z.unknown()).nullable(),
});
export type Entry = z.infer<typeof Entry>;

export const Thread = z.object({ id: z.string(), reporter: StoredActor });
export type Thread = z.infer<typeof Thread>;

const without = (o: Record<string, unknown>) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== null));

/** An entry as someone is sent it. A reporter isn't told who else can view it, who is expected, or that there is a gate. */
export function sent(entry: Entry, to: Actor): Record<string, unknown> {
  const { view, expected_actors: expectedActors, gate, ...rest } = entry;
  return without(to.type === "reporter" ? rest : { ...rest, view, expectedActors, gate });
}

/** Who is expected, as someone is told it. A reporter learns only whether it's them. */
export function expected(actors: Match[], to: Actor): Match[] {
  return to.type === "reporter" ? actors.filter((m) => m.type === "reporter") : actors;
}
