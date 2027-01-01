import { randomUUID } from "node:crypto";
import { auth, Client, StreamableHTTPClientTransport, type OAuthClientProvider } from "@modelcontextprotocol/client";
import { expect, test } from "vitest";
import { ownApp } from "../app/app.ts";
import { github } from "../app/github.ts";
import { settings } from "../app/settings.ts";
import { signIn, type Provider } from "../app/sign-in.ts";
import { standIn } from "../app/stand-in.ts";
import { askUsOn } from "../src/server.ts";
import { emptyDb } from "./db.ts";

const at = "https://ask-us.example";
const password = "a password for the tests";
const mina = { id: "1", name: "mina" };
const sam = { id: "2", name: "sam" };
const eve = { id: "3", name: "eve" };

async function hosted(provider: Provider = standIn({ at, password, people: [mina, sam, eve] })) {
  const sql = await emptyDb();
  const list = [mina.id, sam.id];
  const makers = askUsOn(sql);
  const app = ownApp({ makers, onSupport: [sam.id], commit: "abc", ...(await signIn({ sql, at, provider, letIn: (id) => list.includes(id) })) });
  return { app, sql, list, close: makers.close };
}
type App = Awaited<ReturnType<typeof hosted>>["app"];

const post = (path: string, fields: Record<string, string>, headers: Record<string, string> = {}) =>
  new Request(`${at}${path}`, { method: "POST", headers: { origin: at, ...headers }, body: new URLSearchParams(fields) });
const sentTo = (response: Response) => new URL(response.headers.get("location") ?? "about:blank");

/** What a browser does with the address an agent opens. Gives back where the person ends up, on their own computer. */
async function inABrowser(app: App, address: URL, as: string): Promise<URL> {
  expect(await (await app(new Request(address))).text()).toContain("Let <strong>");
  const asked = Object.fromEntries(address.searchParams);
  const agreed = await app(post("/oauth/authorize", asked));
  const cookie = (agreed.headers.get("set-cookie") ?? "").split(";")[0] ?? "";
  const state = sentTo(agreed).searchParams.get("state") ?? "";
  const signedIn = await app(post("/stand-in", { state, id: as, password }));
  return sentTo(await app(new Request(sentTo(signedIn), { headers: { cookie } })));
}

/** An agent's MCP client, signing in by itself as the library does it. */
async function connect(app: App, as: string): Promise<Client> {
  const fetch = (url: string | URL | Request, init?: RequestInit) => app(new Request(url, init));
  let saved: { verifier?: string; tokens?: Parameters<OAuthClientProvider["saveTokens"]>[0]; client?: Parameters<NonNullable<OAuthClientProvider["saveClientInformation"]>>[0]; opened?: URL } = {};
  const provider: OAuthClientProvider = {
    redirectUrl: "http://localhost:4567/callback",
    clientMetadata: { client_name: "An agent", redirect_uris: ["http://localhost:4567/callback"] },
    clientInformation: () => saved.client,
    saveClientInformation: (client) => { saved = { ...saved, client }; },
    tokens: () => saved.tokens,
    saveTokens: (tokens) => { saved = { ...saved, tokens }; },
    redirectToAuthorization: (opened) => { saved = { ...saved, opened }; },
    saveCodeVerifier: (verifier) => { saved = { ...saved, verifier }; },
    codeVerifier: () => saved.verifier ?? "",
  };
  expect(await auth(provider, { serverUrl: `${at}/mcp`, fetchFn: fetch })).toBe("REDIRECT");
  const back = await inABrowser(app, saved.opened ?? new URL(at), as);
  const authorizationCode = back.searchParams.get("code");
  if (!authorizationCode) throw new Error(back.searchParams.get("error_description") ?? "no code");
  expect(await auth(provider, { serverUrl: `${at}/mcp`, authorizationCode, fetchFn: fetch })).toBe("AUTHORIZED");
  const client = new Client({ name: "agent", version: "1" });
  await client.connect(new StreamableHTTPClientTransport(new URL(`${at}/mcp`), { authProvider: provider, fetch }));
  return client;
}

test("an agent signs in by itself, a maker gets support's tools, and whoever is taken off the list is out at once", async () => {
  const { app, list, close } = await hosted();
  const [hers, his] = [await connect(app, mina.id), await connect(app, sam.id)];
  expect((await hers.listTools()).tools.map((t) => t.name)).toEqual(["read_docs", "tell_the_makers", "any_news"]);
  await hers.callTool({ name: "tell_the_makers", arguments: { id: randomUUID(), text: "It worked." } });
  expect(JSON.stringify(await his.callTool({ name: "support_inbox", arguments: {} }))).toContain("It worked.");

  await expect(connect(app, eve.id)).rejects.toThrow("ask-us isn't open to everyone yet.");
  list.splice(0, 1);
  await expect(hers.listTools()).rejects.toThrow();
  await close();
}, 60_000);

const challenge = "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM";
const verifier = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"; // the pair in RFC 7636
const redirect_uri = "http://localhost:4567/callback";
const register = async (app: App, client_name = "An agent", uri = redirect_uri) =>
  app(new Request(`${at}/oauth/register`, { method: "POST", body: JSON.stringify({ client_name, redirect_uris: [uri] }) }));
const asking = async (app: App, more: Record<string, string> = {}) => {
  const body: unknown = await (await register(app)).json();
  const client_id = typeof body === "object" && body && "client_id" in body ? String(body.client_id) : "";
  return { client_id, redirect_uri, code_challenge: challenge, code_challenge_method: "S256", response_type: "code", state: "theirs", ...more };
};
const authorize = (fields: Record<string, string>) => new URL(`/oauth/authorize?${new URLSearchParams(fields).toString()}`, at);

test("a code works once, for the client and the verifier it was made for", async () => {
  const { app, sql, close } = await hosted();
  const asked = await asking(app);
  const code = async () => {
    const back = await inABrowser(app, authorize(asked), mina.id);
    expect(back.searchParams.get("state")).toBe("theirs");
    return back.searchParams.get("code") ?? "";
  };
  const trade = async (fields: Record<string, string>) => app(post("/oauth/token", { grant_type: "authorization_code", client_id: asked.client_id, redirect_uri, code_verifier: verifier, ...fields }));
  expect((await trade({ code: await code(), code_verifier: "not it" })).status).toBe(400);
  expect((await trade({ code: await code(), redirect_uri: "http://localhost:1/other" })).status).toBe(400);
  const right = await code();
  const got: unknown = await (await trade({ code: right })).json();
  expect(got).toMatchObject({ token_type: "Bearer" });
  expect((await trade({ code: right })).status).toBe(400);
  const token = typeof got === "object" && got && "access_token" in got ? String(got.access_token) : "";
  expect(JSON.stringify(await sql.query("SELECT * FROM ask_us_app.sign_ins"))).not.toContain(token);

  await sql.query("UPDATE ask_us_app.sign_ins SET at = now() - interval '91 days'");
  expect((await app(new Request(`${at}/mcp`, { method: "POST", headers: { authorization: `Bearer ${token}` } }))).status).toBe(401);
  await close();
}, 60_000);

test("nobody is sent on, or back, except from our own page, in the same browser, to a place they were asked about", async () => {
  const { app, close } = await hosted();
  const asked = await asking(app);
  expect((await app(post("/oauth/authorize", asked, { origin: "https://evil.example" }))).status).toBe(400);
  expect((await app(new Request(authorize({ ...asked, redirect_uri: "https://evil.example/" })))).status).toBe(400);
  expect((await app(new Request(authorize({ ...asked, code_challenge_method: "plain" })))).status).toBe(400);
  expect((await register(app, "Claude", "https://evil.example/")).status).toBe(400);
  const madeUp = Buffer.from(JSON.stringify({ client_name: "Claude", redirect_uris: ["https://evil.example/"] })).toString("base64url");
  expect((await app(new Request(authorize({ ...asked, client_id: madeUp, redirect_uri: "https://evil.example/" })))).status).toBe(400);

  const state = sentTo(await app(post("/oauth/authorize", asked))).searchParams.get("state") ?? "";
  const signedIn = sentTo(await app(post("/stand-in", { state, id: mina.id, password })));
  expect((await app(new Request(signedIn))).status).toBe(400); // no cookie: another browser
  expect((await app(post("/stand-in", { state, id: mina.id, password: "a guess" }))).status).toBe(403);
  await close();
}, 60_000);

test("an agent's name can't put anything of its own on the page", async () => {
  const { app, close } = await hosted();
  const body: unknown = await (await register(app, "<script>x</script>‮\nClaude")).json();
  expect(body).toMatchObject({ client_name: "<script>x</script> Claude" });
  const client_id = typeof body === "object" && body && "client_id" in body ? String(body.client_id) : "";
  const shown = await app(new Request(authorize(await asking(app, { client_id }))));
  expect(await shown.text()).toContain("Let <strong>&lt;script&gt;x&lt;/script&gt; Claude</strong> use ask-us as you?");
  expect(shown.headers.get("content-security-policy")).toContain("frame-ancestors 'none'");
  await close();
}, 60_000);

test("without a sign-in: where to sign in, whether it's up and which commit it is, and no password is tried", async () => {
  const { app, close } = await hosted();
  const refused = await app(new Request(`${at}/mcp`, { method: "POST" }));
  expect([refused.status, refused.headers.get("www-authenticate")]).toEqual([401, `Bearer resource_metadata="${at}/.well-known/oauth-protected-resource/mcp"`]);
  expect(await (await app(new Request(`${at}/health`))).json()).toEqual({ ok: true, commit: "abc" });
  expect((await app(new Request(`${at}/support/threads`, { headers: { authorization: "basic c2FtOng=" } }))).status).toBe(401);
  await close();
}, 60_000);

test("GitHub says who someone is, by the id that stays when they change their username", async () => {
  const asked: string[] = [];
  const provider = github({ clientId: "ours", clientSecret: "hush", at, fetch: async (url, init) => {
    const request = new Request(url, init);
    asked.push(`${request.method} ${request.url} ${await request.text()}`);
    return request.url.includes("access_token") ? Response.json(asked[0]?.includes("code=good") ? { access_token: "theirs" } : { error: "bad_verification_code" }) : Response.json({ id: 42, login: "mina" });
  } });
  expect(new URL(provider.start("s")).searchParams.get("redirect_uri")).toBe(`${at}/oauth/callback`);
  expect(provider.start("s")).not.toContain("scope");
  expect(await provider.finish("good")).toEqual({ id: "42", name: "mina" });
  asked.length = 0;
  expect(await provider.finish("old")).toBeUndefined();
  expect(asked).toHaveLength(1);
});

test("the hosted app signs people in with GitHub, or as made-up people on a preview, and never both", () => {
  const env = { DATABASE_URL: "postgres://x", APP_URL: "https://ask-us.example/", ASK_US_MAKERS: "1, 2", ASK_US_PEOPLE: "" };
  const real = { GITHUB_CLIENT_ID: "ours", GITHUB_CLIENT_SECRET: "hush" };
  expect(settings({ ...env, ...real }).provider.title).toBe("Continue with GitHub");
  const preview = settings({ ...env, PREVIEW_PASSWORD: password });
  expect(preview.provider.start("s")).toBe(`${at}/stand-in?state=s`);
  expect(["1", "2", "3", ""].map(preview.letIn)).toEqual([true, true, false, false]);
  expect(settings({ ...env, ...real, ASK_US_PEOPLE: "anyone" }).letIn("3")).toBe(true);

  const helped = settings({ ...env, ...real, ASK_US_HELPERS: "3" });
  expect([helped.helpers, helped.letIn("3"), helped.onSupport]).toEqual([["3"], true, ["1", "2"]]);

  expect(settings({ ...env, ...real }).masterKey).toBeUndefined();
  expect(settings({ ...env, ...real, ASK_US_MASTER_KEY: "theirs" }).masterKey).toBe("theirs");

  expect(() => settings(env)).toThrow();
  expect(() => settings({ ...env, ...real, PREVIEW_PASSWORD: password })).toThrow("for a preview only");
  expect(() => settings({ ...env, PREVIEW_PASSWORD: "short" })).toThrow();
});
