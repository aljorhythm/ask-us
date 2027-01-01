// What someone on support is sent when they read, parsed. It runs in a browser too, so it imports nothing of Node's.
import { z } from "zod";

const Actor = z.object({ type: z.enum(["reporter", "agent support", "human support"]), name: z.string().optional(), identity: z.object({ id: z.string() }) });
export const Entry = z.object({
  id: z.uuid(),
  at: z.coerce.date(),
  actor: Actor,
  view: z.array(z.object({ type: z.string() })),
  text: z.string().optional(),
  refs: z.array(z.object({ kind: z.string(), ref: z.string() })).optional(),
  data: z.record(z.string(), z.unknown()).optional(),
  to: z.array(z.string()).optional(),
  approval: z.object({ why: z.string().optional(), by: z.string().optional() }).optional(),
  approves: z.object({ id: z.uuid() }).optional(),
});
export type Entry = z.infer<typeof Entry>;
/** The agent that works on a thread now. */
const Taken = z.object({ by: z.string(), session: z.string().optional(), until: z.coerce.date() }).optional();
export const Whole = z.object({ id: z.uuid(), reporter: Actor, waitingOn: z.array(z.string()), needsApproval: z.array(Entry), taken: Taken, log: z.array(Entry) });
export type Whole = z.infer<typeof Whole>;
export const Listed = z.object({ id: z.uuid(), reporter: Actor, waitingOn: z.array(z.string()), needsApproval: z.array(Entry), messages: z.number(), first: Entry, last: Entry });
export type Listed = z.infer<typeof Listed>;
export const Refusal = z.object({ error: z.object({ code: z.string(), message: z.string() }) });
