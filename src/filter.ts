import { z } from "zod";
import { Failure } from "./failure.ts";

/** Which threads to list. */
export const Filter = z.strictObject({
  expectedActor: z.literal("me").optional().describe("Only threads that expect whoever is asking: what waits for support, or has news for a reporter. Left out, every thread the caller may view."),
  reporter: z.string().optional().describe("Only this reporter's, by the app's id for them. For support: a reporter only ever gets their own."),
  limit: z.coerce.number().int().min(1).max(100).default(100),
  sortBy: z.enum(["earliestLastLog", "latestLastLog"]).default("earliestLastLog").describe("By the time of the last entry the caller can view."),
});
export type Filter = z.infer<typeof Filter>;

export function parseFilter(params: URLSearchParams): Filter {
  const parsed = Filter.safeParse(Object.fromEntries(params));
  if (!parsed.success) throw new Failure("invalid", "Use expectedActor=me, reporter, limit (1 to 100) and sortBy (earliestLastLog or latestLastLog).");
  return parsed.data;
}
