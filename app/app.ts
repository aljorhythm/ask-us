// ask-us's own app: whoever adds ask-us to an app connects their agent here, reads its docs, and tells its makers what is missing.
// ask-us runs inside it, as it would in any app.
import { readFile } from "node:fs/promises";
import { createMcpHandler, McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { askUs } from "../src/client.ts";
import { feedbackTools, supportTools, type ToolServer } from "../src/mcp.ts";
import type { askUsOn } from "../src/server.ts";

const pages = { overview: "README.md", adding_it: "docs/adding-it.md", product: "product.md", design: "docs/design.md" };
const Page = z.object({ page: z.enum(["overview", "adding_it", "product", "design"]) });

function docsTool(server: ToolServer): void {
  server.registerTool("read_docs", {
    title: "Read ask-us's docs",
    description: `ask-us lets the people who use an app tell its makers what is missing or broken, through their own agent, and brings the answer back. Use this to add it to an app, or to answer a question about it.
overview: what it is. adding_it: everything to write to add it to an app, and usually all you need for that. product: what it's like, and why. design: how all of it works, too long to read in one go.`,
    inputSchema: Page,
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
  }, async (input) => ({ content: [{ type: "text", text: await readFile(new URL(`../${pages[Page.parse(input).page]}`, import.meta.url), "utf8") }] }));
}

export type AppOptions = {
  makers: ReturnType<typeof askUsOn>;
  /** Who is signed in, by the username they have here. */
  signedIn: (request: Request) => string | undefined;
  /** The usernames of ask-us's own makers: they are on support. */
  onSupport: string[];
};

/** Its MCP server at /mcp, and support's API at /support for agents with a key. */
export function ownApp({ makers, signedIn, onSupport }: AppOptions): (request: Request) => Promise<Response> {
  const feedback = askUs(makers);
  return async (request) => {
    const url = new URL(request.url);
    if (/^\/support(\/|$)/.test(url.pathname)) return makers.handle(new Request(new URL((url.pathname.slice("/support".length) || "/") + url.search, url), request));
    if (url.pathname !== "/mcp") return new Response("ask-us's own app. Connect an agent to /mcp.\n", { status: url.pathname === "/" ? 200 : 404 });
    const name = signedIn(request);
    if (!name) return new Response("Sign in first.\n", { status: 401 });
    return createMcpHandler(() => {
      const server = new McpServer({ name: "ask-us", version: "1.0.0" });
      docsTool(server);
      feedbackTools(server, { feedback, reporter: { id: name, name } });
      if (onSupport.includes(name)) supportTools(server, { as: makers.support({ name }) });
      return server;
    }).fetch(request);
  };
}
