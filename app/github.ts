import { z } from "zod";
import type { Provider } from "./sign-in.ts";

const User = z.object({ id: z.number(), login: z.string() });

/** Signing in with GitHub. It asks for nothing but who they are, and GitHub's token is thrown away once that's known. */
export function github({ clientId, clientSecret, at, fetch = globalThis.fetch }: { clientId: string; clientSecret: string; at: string; fetch?: typeof globalThis.fetch }): Provider {
  const callback = `${at}/oauth/callback`;
  return {
    title: "Continue with GitHub",
    start: (state) => `https://github.com/login/oauth/authorize?${new URLSearchParams({ client_id: clientId, redirect_uri: callback, state }).toString()}`,
    finish: async (code) => {
      const traded = await fetch("https://github.com/login/oauth/access_token", {
        method: "POST",
        headers: { accept: "application/json" },
        body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, code, redirect_uri: callback }),
        signal: AbortSignal.timeout(10_000),
      });
      const token = z.object({ access_token: z.string() }).safeParse(await traded.json());
      if (!token.success) return undefined;
      const asked = await fetch("https://api.github.com/user", { headers: { authorization: `Bearer ${token.data.access_token}`, "user-agent": "ask-us" }, signal: AbortSignal.timeout(10_000) });
      const user = User.safeParse(await asked.json());
      return user.success ? { id: String(user.data.id), name: user.data.login } : undefined;
    },
  };
}
