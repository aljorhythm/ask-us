import type { z } from "zod";

export type Answer = { content: { type: "text"; text: string }[]; isError?: boolean };
type Config = { title: string; description: string; inputSchema: z.ZodObject; annotations: { readOnlyHint: boolean; destructiveHint: boolean; openWorldHint: boolean } };
/** An app's MCP server, from either of the official packages: `@modelcontextprotocol/server`, or `@modelcontextprotocol/sdk` before it. */
export type ToolServer = { registerTool(name: string, config: Config, call: (input: unknown) => Promise<Answer>): unknown };

export const say = (...lines: string[]): Answer => ({ content: [{ type: "text", text: lines.join("\n") }] });

/** Quoted, so that nothing in a text can pass for a line of its own. */
export const quoted = (text = "", most = Infinity) => JSON.stringify(text.length > most ? `${text.slice(0, most)}…` : text);

export const minute = (at: Date) => `${at.toISOString().slice(0, 16).replace("T", " ")} UTC`;
