// ask-us's own app: whoever adds ask-us to an app connects their agent here, reads its docs, and tells its makers what is missing.
// ask-us runs inside it, as it would in any app.
import { readFile } from "node:fs/promises";
import { createMcpHandler, McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { home } from "./home.ts";
import { icons, image } from "./icon.ts";
import { askUs } from "../src/client.ts";
import { feedbackTools, supportTools, type ToolServer } from "../src/mcp.ts";
import type { askUsOn } from "../src/server.ts";
import { contents, part } from "./docs.ts";
import type { Person } from "./sign-in.ts";
import type { supportPage } from "../src/page.ts";
import { refusal } from "../src/page-files.ts";
import { isApi, notOnSupport, Place } from "./web.ts";

const pages = { overview: "README.md", words: "docs/words.md", adding_it: "docs/adding-it.md", product: "product.md", design: "docs/design.md" };
const Page = z.strictObject({
  page: z.enum(["overview", "words", "adding_it", "product", "design"]),
  part: z.string().optional().describe("One part of the page, by its heading, such as: The check. Or the end of a link to it, such as: #the-check."),
});
const tooLong = 16_000; // characters: a page longer than this is read in parts

function docsTool(server: ToolServer): void {
  server.registerTool("read_docs", {
    title: "Read ask-us's docs",
    description: `ask-us lets the people who use an app tell its makers what is missing or broken, through their own agent, and brings the answer back. Use this to add it to an app, or to answer a question about it.
overview: what it is. words: what each word means, such as support, agent and human. adding_it: everything to write to add it to an app, and usually all you need for that. product: what it's like, and why. design: how all of it works. It's long, so without a part you get the list of its parts.`,
    inputSchema: Page,
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
  }, async (input) => {
    const asked = Page.parse(input);
    const text = await readFile(new URL(`../${pages[asked.page]}`, import.meta.url), "utf8");
    if (asked.part === undefined) return { content: [{ type: "text", text: text.length > tooLong ? contents(text) : text }] };
    const found = part(text, asked.part);
    if (found !== undefined) return { content: [{ type: "text", text: found }] };
    return { isError: true, content: [{ type: "text", text: `${asked.page} has no part with that heading.\n\n${contents(text)}` }] };
  });
}

export type AppOptions = {
  makers: ReturnType<typeof askUsOn>;
  /** Who is signed in: an id that never changes, and what they're called. */
  signedIn: (request: Request) => Promise<Person | undefined>;
  /** The ids of ask-us's own makers: they are on support. */
  onSupport: string[];
  /** The ids of others who help on support. They see only the threads they're tagged in. */
  helpers?: string[];
  /** What someone who isn't signed in is told. */
  signInFirst?: () => Response;
  /** The page where support reads the threads and answers. It needs `browser` too, and without them there is none. */
  page?: ReturnType<typeof supportPage>;
  /** Signing in with a browser. */
  browser?: {
    /** For a request that writes, only if our own page sent it: `fromOurPage`. */
    signedIn: (request: Request) => Promise<Person | undefined>;
    /** The page that asks them to sign in, and sends them on to where they were going. Left out where everyone is signed in already. */
    signInFirst?: (next: Place | undefined) => Response;
  };
  /** The addresses that signing in has of its own. */
  route?: (request: Request) => Promise<Response | undefined>;
  /** Which commit this is, for /health. */
  commit?: string;
  /** Where an agent connects, as the home page says it. Behind a host, a request doesn't have the address people use. */
  mcp?: string;
  /** Whether anyone may sign in. If not, the home page says so. */
  open?: boolean;
};

const notSignedIn = () => new Response("Sign in first.\n", { status: 401 });

/** Its home page, its MCP server at /mcp, and support's API at /support for agents with a key. */
export function ownApp({ makers, signedIn, onSupport, helpers = [], signInFirst = notSignedIn, page, browser, route, commit = "unknown", mcp, open = false }: AppOptions): (request: Request) => Promise<Response> {
  const feedback = askUs(makers);
  /** Them as someone on support, or nothing if they aren't on it. */
  const asSupport = (person: Person) => {
    const reaches = onSupport.includes(person.id) ? "all" : helpers.includes(person.id) ? "tagged" : undefined;
    return reaches && makers.support({ ...person, reaches });
  };
  return async (request) => {
    const url = new URL(request.url);
    if (url.pathname === "/health") {
      const { status } = await makers.handle(new Request(new URL("/health", url)));
      return Response.json({ ok: status === 200, commit }, { status });
    }
    // Humans here sign in to the app and have no password, so none is tried: each try costs memory, and anyone could make them.
    if (/^\/support(\/|$)/.test(url.pathname) && /^basic/i.test(request.headers.get("authorization") ?? "")) return notSignedIn();
    if (/^\/support(\/|$)/.test(url.pathname)) return makers.handle(new Request(new URL((url.pathname.slice("/support".length) || "/") + url.search, url), request));
    const drawn = image(url.pathname);
    if (drawn) return drawn;
    const signing = await route?.(request);
    if (signing) return signing;
    if (url.pathname === "/") return home({ mcp: mcp ?? `${url.origin}/mcp`, open });
    if (page && browser && ["GET", "POST"].includes(request.method) && /^\/app(\/|$)/.test(url.pathname)) {
      const person = await browser.signedIn(request);
      if (!person && (isApi(url) || request.method !== "GET")) return refusal(401, "signed_out", "Sign in first.");
      if (!person) return browser.signInFirst?.(Place.safeParse(url.pathname).data) ?? notSignedIn();
      const as = asSupport(person);
      if (!as) return isApi(url) ? refusal(403, "not_allowed", "This is for ask-us's makers.") : notOnSupport(person.name);
      return page(request, { as, name: person.name });
    }
    if (url.pathname !== "/mcp") return new Response("There is nothing here. An agent connects to /mcp.\n", { status: 404 });
    const person = await signedIn(request);
    if (!person) return signInFirst();
    return createMcpHandler(() => {
      const server = new McpServer({ name: "ask-us", version: "1.0.0", icons });
      docsTool(server);
      feedbackTools(server, { feedback, reporter: person });
      const as = asSupport(person);
      if (as) supportTools(server, { as, page: page && browser && (() => new URL("/app", mcp ?? url).href) });
      return server;
    }).fetch(request);
  };
}
