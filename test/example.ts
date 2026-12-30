import { randomUUID } from "node:crypto";
import { z } from "zod";
import { StoredActor } from "../src/entry.ts";

/** Sends one person's requests: Mina's to the app, and support's to ask-us. */
export type Send = (method: string, path: string, body?: string) => Promise<Response>;

const uuid = /[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/g;
const time = /\d{4}-\d\d-\d\dT[\d:.]+Z/g;
const label = /\b[et]\d+\b/g;
const Threads = z.object({ thread: z.object({ id: z.string() }) });
const Log = z.object({ thread: z.object({ expectedActors: z.array(z.object({ type: z.string(), name: z.string().optional() })).optional(), log: z.array(z.looseObject({ at: z.string(), actor: z.looseObject({ name: z.string() }), text: z.string().optional() })) }) });

/** A conversation as it's written down: requests go in with e1 and t1 for ids, and come out so, with times that start at 10:00. */
export class Example {
  #people: Record<string, Send>;
  #lines: string[];
  #ids = new Map<string, string>();
  #labels = new Map<string, string>();
  #times = new Map<string, string>();
  #threads = 0;

  constructor(title: string, about: string, people: Record<string, Send>) {
    this.#people = people;
    this.#lines = [`# ${title}`, "", about, "", "*Written by `test/examples.test.ts` from what ask-us really answers. [How to read it](README.md).*"];
  }

  /** One request, and its answer. A body that is text is sent as it is. */
  async step(who: string, what: string, call: string, body?: object | string): Promise<void> {
    const [method = "", path = ""] = call.split(" ");
    const sent = typeof body === "object" ? this.#real(JSON.stringify(body)) : body;
    const response = await this.#send(who, method, this.#real(path), sent);
    const text = await response.text();
    const started = Threads.safeParse(isJson(text) ? JSON.parse(text) : undefined);
    if (started.success && !this.#labels.has(started.data.thread.id)) this.#name(`t${String((this.#threads += 1))}`, started.data.thread.id);
    this.#lines.push("", `## ${what}`, "", "```yaml", `${who}: ${call}`);
    if (typeof body === "object") this.#lines.push(...indented(written(body)));
    else if (body !== undefined) this.#lines.push(`  ${body}`);
    this.#lines.push("", `answer: ${String(response.status)}`, ...indented(this.#shown(text)), "```");
    const id = method === "POST" && response.ok ? /t\d+/.exec(path)?.[0] ?? `t${String(this.#threads)}` : undefined;
    if (id) {
      const { expectedActors = [] } = (await this.#read("Sam", id)).thread;
      this.#lines.push("", `**Next in ${id}:** ${next(expectedActors)}`);
    }
  }

  /** What each of them has in the end. */
  async sees(id: string, ...who: string[]): Promise<void> {
    this.#lines.push("", `## What each of them sees of ${id}`);
    for (const one of who) {
      const { thread } = await this.#read(one, id);
      const lines = thread.log.map(({ at, actor, text, ...rest }) => `${this.#tidy(at)}  ${actor.name.padEnd(8)}${text === undefined ? why(rest) : JSON.stringify(text) + (rest.gate === undefined ? "" : why(rest))}`);
      this.#lines.push("", `${one}:`, "", "```text", ...lines.map((line) => this.#tidy(line)), "```");
    }
  }

  toString(): string {
    const all = `${this.#lines.join("\n")}\n`;
    const left = all.match(uuid);
    if (left) throw new Error(`An id with no name: ${left.join(", ")}`);
    return all;
  }

  #send(who: string, method: string, path: string, body?: string): Promise<Response> {
    const send = this.#people[who];
    if (!send) throw new Error(`Nobody is called ${who}`);
    return send(method, path, body);
  }
  async #read(who: string, id: string) {
    return Log.parse(await (await this.#send(who, "GET", `${who.startsWith("Mina") ? "/ask-us" : ""}/threads/${this.#real(id)}`)).json());
  }
  #name(name: string, id: string): string {
    this.#ids.set(name, id);
    this.#labels.set(id, name);
    return id;
  }
  #real(text: string): string {
    return text.replace(label, (name) => this.#ids.get(name) ?? this.#name(name, randomUUID()));
  }
  #tidy(text: string): string {
    return text.replace(uuid, (id) => this.#labels.get(id) ?? id).replace(time, (at) => {
      const known = this.#times.get(at) ?? `10:${String(this.#times.size).padStart(2, "0")}`;
      this.#times.set(at, known);
      return known;
    });
  }
  #shown(text: string): string[] {
    return isJson(text) ? written(JSON.parse(this.#tidy(JSON.stringify(shorter(JSON.parse(text)))))) : text.trimEnd().split("\n");
  }
}

/** Anyone on support is two matchers, for agents and for humans. */
function next(expected: { type: string; name?: string | undefined }[]): string {
  const names = expected.map((m) => m.name ?? m.type);
  const all = names.includes("agent support") && names.includes("human support");
  return [...(all ? ["support"] : []), ...names.filter((name) => !all || !name.endsWith(" support"))].join(", ") || "nobody";
}

const isJson = (text: string) => text.startsWith("{");
const indented = (lines: string[]) => lines.map((line) => (line ? `  ${line}` : ""));

function why(rest: Record<string, unknown>): string {
  const { gate, releasedAt, release } = z.looseObject({ gate: z.object({ passed: z.boolean(), why: z.string().optional() }).optional(), releasedAt: z.string().optional(), release: z.string().optional() }).parse(rest);
  if (release) return `(lets ${release} through)`;
  if (gate && !gate.passed) return `  (held: ${gate.why ?? ""}${releasedAt ? `; let through ${releasedAt}` : ""})`;
  return "";
}

/** People and matchers in a word or two: they are the longest part of an answer, and the same every time. */
function shorter(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(shorter);
  const actor = StoredActor.safeParse(value);
  if (actor.success) return `${actor.data.name ?? actor.data.identity.id} (${actor.data.type})`;
  if (typeof value !== "object" || value === null) return value;
  const matcher = z.strictObject({ type: z.string() }).safeParse(value);
  if (matcher.success) return matcher.data.type;
  return Object.fromEntries(Object.entries(value).map(([key, one]) => [key, shorter(one)]));
}

const bare = /^(?:[et]\d+|\d\d:\d\d|[\w ]+|[\w ]+ \([\w ]+\))$/;
function word(value: unknown, key = ""): string {
  if (typeof value !== "string") return JSON.stringify(value);
  if (value.length > 1000) return `"${value.slice(0, 20)}…" (${String(value.length)} characters)`;
  // What people wrote is always in quotes, so it stands out.
  return bare.test(value) && !["text", "message"].includes(key) ? value : JSON.stringify(value);
}

/** Close to YAML: a field a line, and short lists on one. */
function written(value: unknown): string[] {
  if (Array.isArray(value)) return value.flatMap((one) => written(one).map((line, i) => (i ? "  " : "- ") + line));
  if (typeof value !== "object" || value === null) return [word(value)];
  return Object.entries(shorter(value) ?? {}).flatMap(([key, one]) => {
    if (Array.isArray(one) && one.every((each) => typeof each !== "object")) return [`${key}: [${one.map((each) => word(each)).join(", ")}]`];
    return typeof one === "object" && one !== null ? [`${key}:`, ...indented(written(one))] : [`${key}: ${word(one, key)}`];
  });
}
