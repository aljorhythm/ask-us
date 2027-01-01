import { z } from "zod";

/** The app's way to ask-us: the address and the app's key, or `createAskUs({ database })` for one inside the app itself. */
export type Copy = { url: string; key: string } | { inside: (request: Request) => Promise<Response> };

/** Someone using the app, as the app knows them. Only `id` is needed. `ref` is a link to them in the app. */
export type Reporter = { id: string; name?: string | undefined; role?: string | undefined; ref?: string | undefined };

// Neither can be kept, and half a character would turn into the same one as any other half.
const Kept = z.string().refine((text) => !text.includes("\0") && text.isWellFormed(), "has a null or half a character in it, which can't be kept");
/**
 * Someone the app has said who they are. Only parsing makes one, and every call needs one: an app in JavaScript can pass anything, and
 * everyone it has no id for would be one person, "undefined", who reads what all of them said.
 */
export const Known = z.object({ id: Kept.refine((id) => id.trim() !== "", "is blank"), name: Kept.optional(), role: Kept.optional(), ref: Kept.optional() }).brand<"Known">();
export type Known = z.infer<typeof Known>;

/** What is wrong with what the app said, and never what it said. */
export const wrongWith = (error: z.ZodError) => error.issues.map(({ path, message }) => [path.join("."), message].filter(Boolean).join(": ")).join(". ");

/** Who is signed in, as the app says for a request, if it's someone. The app's log has why, when what it said can't be used. */
export function signedIn(said: unknown): Known | undefined {
  if (said === undefined || said === null) return undefined;
  const { data, error } = Known.safeParse(said);
  if (error) console.error("ask-us: the app's `reporter` gave someone who can't be used, so they were refused.", wrongWith(error));
  return data;
}

const longestWait = 10_000;

/** Calls ask-us as the app, for one reporter. */
export async function reach(copy: Copy, { id, name, role, ref }: Known, method: string, path: string, body?: string, wait = longestWait): Promise<Response> {
  const reporter = new URLSearchParams({ id, ...(name && { name }), ...(role && { role }), ...(ref && { ref }) });
  const headers = { "ask-us-reporter": reporter.toString(), "content-type": "application/json" };
  const sent = { method, signal: AbortSignal.timeout(wait), ...(body === undefined ? {} : { body }) };
  if ("inside" in copy) return inTime(sent.signal, copy.inside(new Request(`http://ask-us${path}`, { ...sent, headers })));
  return fetch(`${copy.url.replace(/\/+$/, "")}${path}`, {
    ...sent,
    headers: { ...headers, authorization: `Bearer ${copy.key}` },
    redirect: "error", // the key goes to this address and no other
  });
}

/** Nothing inside the app stops by itself when the time is up, as a fetch does. */
const inTime = <T>(signal: AbortSignal, work: Promise<T>): Promise<T> =>
  Promise.race([work, new Promise<never>((_, reject) => { signal.addEventListener("abort", () => { reject(new Error("took too long")); }, { once: true }); })]);
