import { matchesAny, type Actor, type ActorType, type Tagged } from "./actor.ts";

type Written = {
  writer: Actor;
  /** An answer that reaches the reporter, at once or by a release, one that is held, or a note between support. */
  what: "message" | "answer" | "held" | "note";
  /** Who it tags. Left out, a reporter's message is for support, and anything else tags nobody. */
  to?: Tagged[] | undefined;
  /** Who was expected before it. */
  before: Tagged[];
  /** Whether a held answer waits for a human, once this is added. */
  waiting: boolean;
};

const order: ActorType[] = ["reporter", "agent support", "human support"];
const human: Tagged = { type: "human support" };

/** Everyone on support, agents and humans. Who of them acts is up to them. */
export const support: Tagged[] = [{ type: "agent support" }, human];

/** Who is expected after an entry (docs/design.md, "Who is expected next"). */
export function expectedAfter({ writer, what, to, before, waiting }: Written): Tagged[] {
  const stays = (m: Tagged): boolean => {
    if (what === "message") return m.type !== "reporter";
    // A note that tags nobody does nothing for anyone.
    if (m.type === "reporter" || (what === "note" && !to)) return true;
    // One that tags someone hands the thread on.
    if (what === "note" && to?.length) return m.identity !== undefined && !matchesAny([m], writer);
    // The reporter was answered, or needs nothing more. An agent never says so for a human who was tagged by name.
    return writer.type === "agent support" && m.type === "human support" && m.identity !== undefined;
  };
  const tagged = what === "held" ? [] : (to ?? (what === "message" ? support : []));
  const next = [...before.filter(stays), ...tagged, ...(waiting ? [human] : [])];
  const once = new Map(next.map((m) => [`${m.type} ${m.identity?.id ?? ""}`, m]));
  return [...once.values()].sort((a, b) => order.indexOf(a.type) - order.indexOf(b.type));
}
