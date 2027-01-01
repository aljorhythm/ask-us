import { readFile } from "node:fs/promises";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { expect, test } from "vitest";
import { ownApp } from "../app/app.ts";
import { page } from "../app/sign-in.ts";
import { askUsOn, listen } from "../src/server.ts";
import { emptyDb } from "./db.ts";

test("ask-us's own app has an icon: for a browser's tab, signed in or not, and for an agent's list of connectors", async () => {
  const makers = askUsOn(await emptyDb());
  const app = ownApp({ makers, onSupport: [], signedIn: (request) => Promise.resolve(request.url.includes("as=mina") ? { id: "mina", name: "mina" } : undefined) });
  const running = await listen(app, 0, "127.0.0.1");
  const at = `http://127.0.0.1:${String(running.port)}`;
  for (const [name, type] of [["favicon.svg", "image/svg+xml"], ["favicon.ico", "image/x-icon"]] as const) {
    const got = await fetch(`${at}/${name}`);
    expect(got.headers.get("content-type")).toBe(type);
    expect(Buffer.from(await got.arrayBuffer()).equals(await readFile(new URL(`../app/${name}`, import.meta.url)))).toBe(true); // every byte of it
  }
  const client = new Client({ name: "agent", version: "1" });
  await client.connect(new StreamableHTTPClientTransport(new URL(`${at}/mcp?as=mina`)));
  const svg = await readFile(new URL("../app/favicon.svg", import.meta.url), "base64");
  expect(client.getServerVersion()?.icons).toEqual([{ src: `data:image/svg+xml;base64,${svg}`, mimeType: "image/svg+xml", sizes: ["any"] }]);
  await client.close();
  await running.close();
  await makers.close();
}, 60_000);

test("its pages name the icon, and may load it", async () => {
  const shown = page("<h1>Hello</h1>");
  expect(shown.headers.get("content-security-policy")).toContain("img-src 'self'");
  expect(await shown.text()).toContain('<link rel="icon" href="/favicon.svg" type="image/svg+xml">');
});
