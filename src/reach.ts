/** Where a copy of ask-us is, and the app's key to it. */
export type Copy = { url: string; key: string };

/** Someone using the app, as the app knows them. Only `id` is needed. `ref` is a link to them in the app. */
export type Reporter = { id: string; name?: string; role?: string; ref?: string };

const longestWait = 10_000;

/** Calls ask-us as the app, for one reporter. */
export function reach({ url, key }: Copy, { id, name, role, ref }: Reporter, method: string, path: string, body?: string): Promise<Response> {
  const reporter = new URLSearchParams({ id, ...(name && { name }), ...(role && { role }), ...(ref && { ref }) });
  return fetch(`${url.replace(/\/+$/, "")}${path}`, {
    method,
    headers: { authorization: `Bearer ${key}`, "ask-us-reporter": reporter.toString(), "content-type": "application/json" },
    redirect: "error", // the key goes to this address and no other
    signal: AbortSignal.timeout(longestWait),
    ...(body === undefined ? {} : { body }),
  });
}
