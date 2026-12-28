const largest = 64 * 1024;

export const tooLarge = "The request is over 64 KB. A text is at most 4,000 characters.";

/** A request's body, or nothing if it's over 64 KB: it stops reading there. */
export async function readBody(request: Request): Promise<string | undefined> {
  const body: AsyncIterable<Uint8Array> | Uint8Array[] = request.body ?? [];
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of body) {
    size += chunk.byteLength;
    if (size > largest) return undefined;
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString("utf8");
}
