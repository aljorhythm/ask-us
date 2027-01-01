// Signing in to ask-us's own app, as an agent's MCP client does it: OAuth 2.1, with this app as the authorization server. Who the person is
// comes from a provider (GitHub). Clients register themselves and have no secret, so PKCE stands in for one.
import { createHash, randomBytes } from "node:crypto";
import { z } from "zod";
import { readBody } from "../src/body.ts";
import type { Sql } from "../src/sql.ts";
import { escape, hidden, page } from "./page.ts";
import { fromOurPage, Place } from "./web.ts";

/** `id` never changes. `name` is what they're called there now. */
export type Person = { id: string; name: string };

export type Provider = {
  /** What the button says: "Continue with GitHub". */
  title: string;
  /** Where the person goes to say who they are. They come back to /oauth/callback with the same state, and a code. */
  start: (state: string) => string;
  /** Who that code is for, or nobody. */
  finish: (code: string) => Promise<Person | undefined>;
  /** Pages of its own, if it has any here. */
  route?: (request: Request) => Promise<Response | undefined>;
};

export type SignInOptions = {
  sql: Sql;
  /** This app's own address, such as https://ask-us.example. */
  at: string;
  provider: Provider;
  /** Asked at every request, so whoever is taken off the list is out at once. */
  letIn: (id: string) => boolean;
};

const Client = z.object({ client_name: z.string().default("An app"), redirect_uris: z.array(z.string()).min(1).max(10) });
const Asked = z.object({ client_id: z.string(), redirect_uri: z.string(), code_challenge: z.string().regex(/^[\w-]{43}$/), state: z.string().max(2000).default("") });
const Asking = Asked.extend({ response_type: z.literal("code"), code_challenge_method: z.literal("S256") });
const Trade = z.object({ grant_type: z.literal("authorization_code"), code: z.string(), client_id: z.string(), redirect_uri: z.string(), code_verifier: z.string() });
type Asked = z.infer<typeof Asked>;

const cookie = "__Host-ask_us_sign_in";
const signedInCookie = "__Host-ask_us_signed_in";
const set = (name: string, value: string, seconds: number) => ({ "set-cookie": `${name}=${value}; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=${String(seconds)}` });
const lasts = 90 * 24 * 60 * 60; // seconds
const hash = (text: string) => createHash("sha256").update(text).digest("base64url");
const secret = () => randomBytes(32).toString("base64url");

/** Each thing put in can be taken out once, within ten minutes. In memory: a restart loses only the sign-ins under way. */
export function keptBriefly<T>() {
  const kept = new Map<string, { value: T; until: number }>();
  return {
    put(value: T): string {
      for (const [key, { until }] of kept) if (until < Date.now() || kept.size >= 1000) kept.delete(key);
      const key = secret();
      kept.set(key, { value, until: Date.now() + 10 * 60_000 });
      return key;
    },
    take(key: string): T | undefined {
      const found = kept.get(key);
      kept.delete(key);
      return found && found.until >= Date.now() ? found.value : undefined;
    },
  };
}

export async function signIn({ sql, at, provider, letIn }: SignInOptions) {
  await sql.run("CREATE SCHEMA IF NOT EXISTS ask_us_app; CREATE TABLE IF NOT EXISTS ask_us_app.sign_ins (token text PRIMARY KEY, person text NOT NULL, name text NOT NULL, at timestamptz NOT NULL DEFAULT now())");
  /** An agent asks for a code, or a browser for one of our own pages. */
  const underWay = keptBriefly<{ agent: Asked } | { next: Place }>();
  const allowed = keptBriefly<{ asked: Asked; person: Person }>();

  const ask = (url: URL) => {
    const asking = Asking.safeParse(Object.fromEntries(url.searchParams));
    const client = asking.success ? clientOf(asking.data) : undefined;
    return asking.success && client ? page(consent(client, asking.data, provider.title)) : page(wrong, 400);
  };

  /** They pressed the button, on our own page: only then are they sent on, and the cookie ties what comes back to this browser. */
  const sendOn = async (request: Request) => {
    const asked = Asked.safeParse(await form(request));
    if (request.headers.get("origin") !== at || !asked.success || !clientOf(asked.data)) return page(wrong, 400);
    return start({ agent: asked.data });
  };

  const sendOnInBrowser = async (request: Request) => {
    const next = Place.safeParse((await form(request)).next);
    return request.headers.get("origin") === at && next.success ? start({ next: next.data }) : page(wrong, 400);
  };

  const start = (what: { agent: Asked } | { next: Place }) => {
    const state = underWay.put(what);
    return to(provider.start(state), set(cookie, state, 600));
  };

  const comeBack = async (request: Request, url: URL) => {
    const state = url.searchParams.get("state") ?? "";
    const same = (request.headers.get("cookie") ?? "").split("; ").includes(`${cookie}=${state}`);
    const found = same ? underWay.take(state) : undefined;
    if (!found) return page(wrong, 400);
    const person = await whoCameBack(url.searchParams.get("code"));
    if ("next" in found) {
      if ("error" in person) return page(`<h1>You aren't signed in</h1><p>${escape(person.why)}</p><p><a href="${found.next}">Try again</a></p>`, 403);
      return to(found.next, set(signedInCookie, await keep(person), lasts));
    }
    const asked = found.agent;
    const back = (answer: Record<string, string>) => {
      const there = new URL(asked.redirect_uri);
      for (const [name, value] of Object.entries({ ...answer, ...(asked.state && { state: asked.state }) })) there.searchParams.set(name, value);
      return to(there.href, set(cookie, "", 0));
    };
    return "error" in person ? back({ error: person.error, error_description: person.why }) : back({ code: allowed.put({ asked, person }) });
  };

  const whoCameBack = async (code: string | null): Promise<Person | { error: string; why: string }> => {
    let person: Person | undefined;
    try {
      person = code ? await provider.finish(code) : undefined;
    } catch {
      return { error: "server_error", why: "Signing in didn't work just now. Try again in a while." };
    }
    if (!person) return { error: "access_denied", why: "You didn't sign in." };
    return letIn(person.id) ? person : { error: "access_denied", why: "ask-us isn't open to everyone yet." };
  };

  /** Keeps a sign-in, and gives back its token: once, since only a hash is kept. */
  const keep = async ({ id, name }: Person): Promise<string> => {
    const token = secret();
    await sql.query("DELETE FROM ask_us_app.sign_ins WHERE at < now() - interval '90 days'");
    await sql.query("INSERT INTO ask_us_app.sign_ins (token, person, name) VALUES ($1, $2, $3)", [hash(token), id, name]);
    return token;
  };

  const whose = async (token: string | undefined): Promise<Person | undefined> => {
    if (!token) return undefined;
    const rows = await sql.query("SELECT person AS id, name FROM ask_us_app.sign_ins WHERE token = $1 AND at > now() - interval '90 days'", [hash(token)]);
    const [person] = z.array(z.object({ id: z.string(), name: z.string() })).parse(rows);
    return person && letIn(person.id) ? person : undefined;
  };

  const inCookie = (request: Request) => (request.headers.get("cookie") ?? "").split("; ").find((c) => c.startsWith(`${signedInCookie}=`))?.slice(signedInCookie.length + 1);

  const signOut = async (request: Request) => {
    if (request.headers.get("origin") !== at) return page(wrong, 400);
    await sql.query("DELETE FROM ask_us_app.sign_ins WHERE token = $1", [hash(inCookie(request) ?? "")]);
    return to("/", set(signedInCookie, "", 0));
  };

  const trade = async (request: Request) => {
    const read = Trade.safeParse(await form(request));
    if (!read.success) return Response.json({ error: "invalid_request" }, { status: 400 });
    const { code, client_id, redirect_uri, code_verifier } = read.data;
    const found = allowed.take(code);
    if (!found || found.asked.client_id !== client_id || found.asked.redirect_uri !== redirect_uri || found.asked.code_challenge !== hash(code_verifier)) {
      return Response.json({ error: "invalid_grant" }, { status: 400 });
    }
    return Response.json({ access_token: await keep(found.person), token_type: "Bearer", expires_in: lasts }, { headers: { "cache-control": "no-store" } });
  };

  return {
    /** Who this request is from, by the token their agent got. A token lasts 90 days. */
    async signedIn(request: Request): Promise<Person | undefined> {
      const [, token] = /^Bearer (\S+)$/i.exec(request.headers.get("authorization") ?? "") ?? [];
      return whose(token);
    },
    /** The same for a browser, by its cookie. That never opens the MCP server, which another site could then have it send to. */
    browser: {
      signedIn: (request: Request) => whose(fromOurPage(request, at) ? inCookie(request) : undefined),
      signInFirst: (next: Place = "/app") => page(`<h1>Support's threads</h1><p>For ask-us's makers, and whoever helps them: what people told them, and what was answered.</p>
<form method="post" action="/sign-in">${hidden({ next })}<button>${escape(provider.title)}</button></form>`, 401),
    },
    /** What tells an agent that it has to sign in, and where. */
    signInFirst: () => new Response("Sign in first.\n", { status: 401, headers: { "www-authenticate": `Bearer resource_metadata="${at}/.well-known/oauth-protected-resource/mcp"` } }),
    /** The addresses signing in has, or nothing if this is another. */
    async route(request: Request): Promise<Response | undefined> {
      const url = new URL(request.url);
      switch (`${request.method} ${url.pathname}`) {
        case "GET /.well-known/oauth-protected-resource":
        case "GET /.well-known/oauth-protected-resource/mcp":
          return Response.json({ resource: `${at}/mcp`, authorization_servers: [at], bearer_methods_supported: ["header"] });
        case "GET /.well-known/oauth-authorization-server":
          return Response.json({
            issuer: at,
            authorization_endpoint: `${at}/oauth/authorize`,
            token_endpoint: `${at}/oauth/token`,
            registration_endpoint: `${at}/oauth/register`,
            response_types_supported: ["code"],
            grant_types_supported: ["authorization_code"],
            code_challenge_methods_supported: ["S256"],
            token_endpoint_auth_methods_supported: ["none"],
          });
        case "POST /oauth/register": return register(await readBody(request));
        case "GET /oauth/authorize": return ask(url);
        case "POST /oauth/authorize": return sendOn(request);
        case "GET /oauth/callback": return comeBack(request, url);
        case "POST /sign-in": return sendOnInBrowser(request);
        case "POST /sign-out": return signOut(request);
        case "POST /oauth/token": return trade(request);
        default: return provider.route?.(request);
      }
    },
  };
}

// ── clients ──────────────────────────────────────────────────────────────────────────────────────────────────────────
// Nothing is kept about a client: its id is what it registered, and is checked again each time. Making one up gains nothing over registering.

const hostedClients = ["https://claude.ai/api/mcp/auth_callback", "https://claude.com/api/mcp/auth_callback"];
const thisComputer = (uri: string) => {
  const url = URL.parse(uri);
  return url?.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) && !uri.includes("#");
};

function register(body: string | undefined): Response {
  let read;
  try {
    read = Client.safeParse(JSON.parse(body ?? ""));
  } catch {
    return Response.json({ error: "invalid_client_metadata" }, { status: 400 });
  }
  if (!read.success) return Response.json({ error: "invalid_client_metadata" }, { status: 400 });
  const { redirect_uris } = read.data;
  if (!redirect_uris.every((uri) => hostedClients.includes(uri) || thisComputer(uri))) {
    return Response.json({ error: "invalid_redirect_uri", error_description: "People are sent back only to an agent on their own computer, or to Claude." }, { status: 400 });
  }
  // People read the name when they're asked: one line, with nothing that hides or turns letters.
  const client_name = read.data.client_name.replace(/\p{Cf}/gu, "").replace(/[\p{Cc}\s]+/gu, " ").trim().slice(0, 60) || "An app";
  const client_id = Buffer.from(JSON.stringify({ client_name, redirect_uris })).toString("base64url");
  return Response.json({ client_id, client_name, redirect_uris, token_endpoint_auth_method: "none", grant_types: ["authorization_code"], response_types: ["code"] }, { status: 201 });
}

/** The name of the client this is from, if it's one we'd have registered, for the place it asks to go back to. */
function clientOf({ client_id, redirect_uri }: Asked): string | undefined {
  try {
    const client = Client.parse(JSON.parse(Buffer.from(client_id, "base64url").toString("utf8")));
    const known = client.redirect_uris.includes(redirect_uri) && (hostedClients.includes(redirect_uri) || thisComputer(redirect_uri));
    return known ? client.client_name.replace(/[\p{Cf}\p{Cc}]/gu, "").slice(0, 60) : undefined;
  } catch {
    return undefined;
  }
}

// ── pages ────────────────────────────────────────────────────────────────────────────────────────────────────────────

const to = (location: string, headers: Record<string, string> = {}) => new Response(null, { status: 303, headers: { location, "cache-control": "no-store", ...headers } });

export const form = async (request: Request) => Object.fromEntries(new URLSearchParams(await readBody(request) ?? ""));

const wrong = "<h1>This sign-in can't go on</h1><p>It may be too old, or from another browser. Start again from where you began.</p>";

const consent = (client: string, asked: Asked, title: string) => `<h1>Let <strong>${escape(client)}</strong> use ask-us as you?</h1>
<p>It can read ask-us's docs, tell its makers what you ask it to, and read you their answers. If you're one of the makers, it can also read what people wrote, and answer them as you.</p>
<p>From your account, ask-us keeps only your username and its id. Afterwards you go back to <strong>${thisComputer(asked.redirect_uri) ? "this computer" : escape(new URL(asked.redirect_uri).hostname)}</strong>.</p>
<form method="post" action="/oauth/authorize">${hidden({ client_id: asked.client_id, redirect_uri: asked.redirect_uri, code_challenge: asked.code_challenge, state: asked.state })}<button>${escape(title)}</button></form>
<p>If you didn't ask for this, close the page.</p>`;
