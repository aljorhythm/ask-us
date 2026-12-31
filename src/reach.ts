/** The app's way to ask-us: the address and the app's key, or `createAskUs({ database })` for one inside the app itself. */
export type Copy = { url: string; key: string } | { inside: (request: Request) => Promise<Response> };

/** Someone using the app, as the app knows them. Only `id` is needed. `ref` is a link to them in the app. */
export type Reporter = { id: string; name?: string; role?: string; ref?: string };

const longestWait = 10_000;

/** Calls ask-us as the app, for one reporter. */
export async function reach(copy: Copy, { id, name, role, ref }: Reporter, method: string, path: string, body?: string, wait = longestWait): Promise<Response> {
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
