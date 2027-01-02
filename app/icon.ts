// The app's icon: a question, in a speech bubble that loops back as an arrow: the answer. favicon.ico is favicon.svg at 16, 32 and 48 pixels, for what
// can't draw an SVG.
import { readFile } from "node:fs/promises";

const svg = await readFile(new URL("favicon.svg", import.meta.url));
const approving = await readFile(new URL("approving.png", import.meta.url));
const ico = await readFile(new URL("favicon.ico", import.meta.url));

/** What an agent's client may show beside the app's name. */
export const icons = [{ src: `data:image/svg+xml;base64,${svg.toString("base64")}`, mimeType: "image/svg+xml", sizes: ["any"] }];

/** The icon, or the home page's picture, if this is its address. */
export function image(path: string): Response | undefined {
  const headers = { "cache-control": "public, max-age=86400" };
  if (path === "/favicon.svg") return new Response(svg, { headers: { ...headers, "content-type": "image/svg+xml" } });
  if (path === "/favicon.ico") return new Response(ico, { headers: { ...headers, "content-type": "image/x-icon" } });
  if (path === "/approving.png") return new Response(approving, { headers: { ...headers, "content-type": "image/png" } });
  return undefined;
}
