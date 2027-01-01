import { z } from "zod";
import type { Actor } from "./actor.ts";
import { Failure } from "./failure.ts";

// Postgres has no null character, so nothing it keeps can have one.
const Kept = z.string().refine((text) => !text.includes("\0"));

/** Which threads to list. */
export const Filter = z.strictObject({
  waitingOn: z.string().optional().describe("Only threads that wait on someone: `me`, `reporter` for those where support asked for a reply, or a name on support. For support only. Left out, every thread the caller may view."),
  news: z.literal("true").optional().describe("Only threads where someone wrote since the reporter last did. For a reporter only."),
  reporter: Kept.optional().describe("Only this reporter's, by the app's id for them. For support only: a reporter gets their own, and is refused if they send it."),
  limit: z.coerce.number().int().min(1).max(100).default(100),
  sortBy: z.enum(["earliestLastLog", "latestLastLog"]).default("earliestLastLog").describe("By the time of the last entry the caller can view that says something."),
});
export type Filter = z.infer<typeof Filter>;

const ReportersFilter = Filter.omit({ waitingOn: true, reporter: true });
const SupportsFilter = Filter.omit({ news: true });

export function parseFilter(params: URLSearchParams, reader: Actor): Filter {
  const isReporter = reader.type === "reporter";
  const parsed = (isReporter ? ReportersFilter : SupportsFilter).safeParse(Object.fromEntries(params));
  if (!parsed.success) throw new Failure("invalid", `Use ${isReporter ? "news=true" : "waitingOn (me, reporter, or a name on support), reporter (an id)"}, limit (1 to 100) and sortBy (earliestLastLog or latestLastLog).`);
  return parsed.data;
}
