import { z } from "zod";
import { github } from "./github.ts";
import type { Provider } from "./sign-in.ts";
import { standIn } from "./stand-in.ts";

const ids = z.string().default("").transform((list) => list.split(",").map((id) => id.trim()).filter(Boolean));
const Settings = z.object({
  DATABASE_URL: z.string().min(1),
  APP_URL: z.url().transform((url) => new URL(url).origin),
  PORT: z.coerce.number().default(3000),
  ASK_US_COMMIT: z.string().default("unknown"),
  ASK_US_MAKERS: ids,
  ASK_US_HELPERS: ids,
  ASK_US_PEOPLE: ids,
  ASK_US_MASTER_KEY: z.string().optional(),
});
const WithGitHub = z.object({ GITHUB_CLIENT_ID: z.string().min(1), GITHUB_CLIENT_SECRET: z.string().min(1) });
const OnAPreview = z.object({ PREVIEW_PASSWORD: z.string().min(16) });

/** What the hosted app is told by its environment. It signs people in with GitHub, or on a preview as made-up people, and never both. */
export function settings(env: Record<string, string | undefined>) {
  const { DATABASE_URL: database, APP_URL: at, PORT: port, ASK_US_COMMIT: commit, ASK_US_MAKERS: onSupport, ASK_US_HELPERS: helpers, ASK_US_PEOPLE: people, ASK_US_MASTER_KEY: masterKey } = Settings.parse(env);
  const provider = (): Provider => {
    if (env.PREVIEW_PASSWORD === undefined) {
      const { GITHUB_CLIENT_ID: clientId, GITHUB_CLIENT_SECRET: clientSecret } = WithGitHub.parse(env);
      return github({ clientId, clientSecret, at });
    }
    if (env.GITHUB_CLIENT_ID !== undefined) throw new Error("PREVIEW_PASSWORD is for a preview only, and this has GitHub's sign-in too.");
    return standIn({ at, password: OnAPreview.parse(env).PREVIEW_PASSWORD, people: [{ id: "mina", name: "mina" }, { id: "sam", name: "sam" }, { id: "kim", name: "kim" }] });
  };
  const open = people.includes("anyone");
  const letIn = (id: string) => open || [...people, ...onSupport, ...helpers].includes(id);
  return { database, at, port, commit, onSupport, helpers, letIn, open, masterKey, provider: provider() };
}
