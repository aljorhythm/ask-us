// A page for the humans on support: what waits for them, each thread, answering, and approving what an agent wrote. An app serves it at an
// address it chooses, and lets in only whom it has signed in and knows to be on support, as it does for `supportTools`.
import { built, pageOf, type PageOptions, type Reader } from "./page-files.ts";

export type { PageOptions, Reader };

/** Made once, when the app starts. Give it every request at that address and under it, with who is reading. */
export const supportPage = (options: PageOptions): ((request: Request, reader: Reader) => Promise<Response>) => pageOf(built(new URL("../dist/page/", import.meta.url)), options);
