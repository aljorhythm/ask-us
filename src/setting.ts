import { z } from "zod";

/** A setting, parsed when it's given. If it can't be, the error says which one it is and what it has to be, and never what it was: some are secrets. */
export function setting<T>(name: string, schema: z.ZodType<T>, given: unknown): T {
  const parsed = schema.safeParse(given);
  if (!parsed.success) throw new Error(`${name}: ${parsed.error.issues[0]?.message ?? "it can't be used"}`);
  return parsed.data;
}

const port = "it has to be a number from 0 to 65535.";
/** From the environment, where everything is text. Not just turned into a number: an empty one would be 0, which is any port. */
export const Port = z.string(port).regex(/^\d{1,5}$/, port).transform(Number).refine((n) => n <= 65_535, port).default(3000);

const database = "set it to the Postgres database ask-us keeps its threads in.";
/** Without one, the driver would look for a Postgres on this computer. */
export const Database = z.string(database).refine((url) => url.trim() !== "", database);

const masterKey = "the master key needs at least 32 characters and no spaces: openssl rand -hex 32 makes one.";
export const MasterKey = z.string(masterKey).regex(/^\S{32,}$/, masterKey).brand<"MasterKey">();
export type MasterKey = z.infer<typeof MasterKey>;

/** A list in one setting, such as `sam, kim`. */
export const List = z.string().default("").transform((list) => list.split(",").map((one) => one.trim()).filter(Boolean));
