import { argon2, createHash, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { z } from "zod";
import type { Match } from "./actor.ts";
import { Matcher } from "./entry.ts";
import { Failure } from "./failure.ts";
import type { MasterKey } from "./setting.ts";
import type { Query } from "./sql.ts";

const Row = z.object({ id: z.uuid(), type: z.enum(["app", "agent support", "human support"]), name: z.string(), shows: z.array(Matcher), reaches: z.enum(["all", "tagged"]), secret: z.string() });

/** Whoever sends a request with credentials of their own: the app, or an actor on support. */
export type Caller = Omit<z.infer<typeof Row>, "secret">;

/** Every thread, or only those that ever waited on them by name. */
export type Reaches = Caller["reaches"];

/** All of support, and so not the reporter: what support shows its entries to until told otherwise. */
export const support: Match[] = [{ type: "agent support" }, { type: "human support" }];

const newKey = () => `ask_us_${randomBytes(32).toString("base64url")}`;
const taken = ["support", "reporter", "human", "me"];

/** Adds the app or an agent, and gives back its key: once, since only a hash is kept. */
export async function addKey(sql: Query, { type, name, shows = support, reaches = "all" }: { type: "app" | "agent support"; name: string; shows?: Match[]; reaches?: Reaches }): Promise<string> {
  const key = newKey();
  await add(sql, { type, name, shows, reaches, secret: hashKey(key) });
  return key;
}

export async function addHuman(sql: Query, { name, password, shows = support, reaches = "tagged" }: { name: string; password: string; shows?: Match[]; reaches?: Reaches }): Promise<void> {
  await add(sql, { type: "human support", name, shows, reaches, secret: await hashPassword(password) });
}

/** Gives an agent a key, for the master key: a new agent, or the same one again, whose key before stops working. It may answer, so it's checked. */
export async function giveKey(sql: Query, name: string): Promise<string> {
  if (!/^[\w-]{1,60}$/.test(name)) throw new Failure("invalid", "An agent's name is up to 60 letters, digits, - and _.");
  if (taken.includes(name)) throw new Failure("invalid", `Nobody can be named ${name}: it means something else already.`);
  const key = newKey();
  const given = await sql.query(
    "INSERT INTO ask_us.callers (id, type, name, shows, reaches, secret) VALUES ($1, 'agent support', $2, $3, 'all', $4) ON CONFLICT (name) DO UPDATE SET secret = excluded.secret WHERE callers.type = 'agent support' RETURNING id",
    [randomUUID(), name, JSON.stringify([...support, { type: "reporter" }]), hashKey(key)],
  );
  if (given.length === 0) throw new Failure("invalid", `${name} is someone else here, and not an agent. Use another name.`);
  return key;
}

/** The agent stays on support with no key, so what waits on it can still be found, and it's the same one if it's given a key again. */
export async function takeKey(sql: Query, name: string): Promise<void> {
  const changed = await sql.query("UPDATE ask_us.callers SET secret = '' WHERE type = 'agent support' AND name = $1 RETURNING id", [name]);
  if (changed.length === 0) throw new Failure("not_found", "There is no such agent.");
}

/** Whether a request has the master key. Hashed first, so the two are as long as each other and comparing them says nothing. */
export function isMaster(masterKey: MasterKey, header: string | null): boolean {
  const [scheme, value = ""] = (header ?? "").split(" ");
  return scheme === "Bearer" && timingSafeEqual(Buffer.from(hashKey(value)), Buffer.from(hashKey(masterKey)));
}

const Said = z.string().refine((text) => text.trim() !== "" && !text.includes("\0") && text.isWellFormed(), "is blank, or has a character that can't be kept");
/** What the app says of a human on support, whom it has signed in. */
const Human = z.object({ id: Said, name: Said.refine((name) => !taken.includes(name), "means something else already"), reaches: Row.shape.reaches.optional() });
type Human = z.infer<typeof Human>;

/**
 * A human on support whose sign-in is the app's, by the app's id for them: added the first time, with no password that would let them in any
 * other way. Their name and what they reach are what the app says now. If it doesn't say what they reach, it's as it was, and someone new
 * reaches what they're tagged in.
 */
export async function humanOfTheApp(sql: Query, said: unknown): Promise<Caller> {
  const { data: human, error } = Human.safeParse(said);
  if (error) throw new Failure("invalid", `The app has to say who on support this is. ${error.issues.map(({ path, message }) => `${path.join(".")}: ${message}`).join(". ")}`);
  const known = (await find(sql, "app_id = $1", human.id)) ?? (await knownByName(sql, human)) ?? (await addHumanOfTheApp(sql, human));
  if (known.name === human.name && (human.reaches === undefined || known.reaches === human.reaches)) return known;
  // Someone else's name stays theirs.
  const [now] = z.array(Row).parse(await sql.query(
    "UPDATE ask_us.callers c SET reaches = $2, name = CASE WHEN EXISTS (SELECT 1 FROM ask_us.callers o WHERE o.name = $3) THEN c.name ELSE $3 END WHERE id = $1 RETURNING *",
    [known.id, human.reaches ?? known.reaches, human.name],
  ));
  return now ? caller(now) : known;
}

/** Whoever the app's humans were before it gave their ids, when a name was all there was: theirs from now on. */
async function knownByName(sql: Query, { id, name }: Human): Promise<Caller | undefined> {
  const [known] = z.array(Row).parse(await sql.query("UPDATE ask_us.callers SET app_id = $1 WHERE type = 'human support' AND name = $2 AND app_id IS NULL AND secret = $3 RETURNING *", [id, name, nobody]));
  return known && caller(known);
}

async function addHumanOfTheApp(sql: Query, { id, name, reaches = "tagged" }: Human): Promise<Caller> {
  const [added] = z.array(Row).parse(await sql.query(
    "INSERT INTO ask_us.callers (id, type, name, shows, reaches, secret, app_id) VALUES ($1, 'human support', $2, $3, $4, $5, $6) ON CONFLICT DO NOTHING RETURNING *",
    [randomUUID(), name, JSON.stringify([...support, { type: "reporter" }]), reaches, nobody, id],
  ));
  // Several first requests at once: another one added them.
  const known = added ? caller(added) : await find(sql, "app_id = $1", id);
  if (!known) throw new Failure("invalid", `Someone else on support is called ${name} here, so the app has to give this person another name.`);
  return known;
}

async function add(sql: Query, row: Omit<z.infer<typeof Row>, "id">): Promise<void> {
  if (taken.includes(row.name)) throw new Error(`Nobody can be named ${row.name}: it means something else already.`);
  const added = await sql.query("INSERT INTO ask_us.callers (id, type, name, shows, reaches, secret) VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT (name) DO NOTHING RETURNING id", [randomUUID(), row.type, row.name, JSON.stringify(row.shows), row.reaches, row.secret]);
  if (added.length === 0) throw new Error(`There is already someone named ${row.name}.`);
}

/** Who these credentials belong to: a Bearer key, or a Basic username and password. */
export async function authorise(sql: Query, header: string | null): Promise<Caller | undefined> {
  const [scheme, value = ""] = (header ?? "").split(" ");
  if (scheme === "Bearer") return find(sql, "type <> 'human support' AND secret = $1", hashKey(value));
  if (scheme !== "Basic") return undefined;
  const [, name, password] = /^([^:\0]+):([^\0]*)$/.exec(Buffer.from(value, "base64").toString("utf8")) ?? [];
  if (name === undefined || password === undefined) return undefined; // not a username and a password: nobody's
  const rows = z.array(Row).parse(await sql.query("SELECT * FROM ask_us.callers WHERE type = 'human support' AND name = $1", [name]));
  // A name that isn't there costs the same time as a wrong password.
  const right = await isPassword(password, rows[0]?.secret ?? nobody);
  return right && rows[0] ? caller(rows[0]) : undefined;
}

async function find(sql: Query, where: string, value: string): Promise<Caller | undefined> {
  const rows = z.array(Row).parse(await sql.query(`SELECT * FROM ask_us.callers WHERE ${where}`, [value]));
  return rows[0] && caller(rows[0]);
}

const caller = ({ id, type, name, shows, reaches }: z.infer<typeof Row>): Caller => ({ id, type, name, shows, reaches });

// A key is long and random, so a plain hash is enough. A password isn't.
const hashKey = (key: string) => createHash("sha256").update(key).digest("hex");

const derive = promisify(argon2);
const argon = (password: string, nonce: Buffer) => derive("argon2id", { message: password, nonce, parallelism: 1, tagLength: 32, memory: 19_456, passes: 2 });

async function hashPassword(password: string): Promise<string> {
  const nonce = randomBytes(16);
  return `${nonce.toString("base64url")}.${(await argon(password, nonce)).toString("base64url")}`;
}

async function isPassword(password: string, stored: string): Promise<boolean> {
  const [nonce = "", hash = ""] = stored.split(".");
  return timingSafeEqual(await argon(password, Buffer.from(nonce, "base64url")), Buffer.from(hash, "base64url"));
}

const nobody = `${Buffer.alloc(16).toString("base64url")}.${Buffer.alloc(32).toString("base64url")}`;
