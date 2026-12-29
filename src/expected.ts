import { covers, matchesAny, type Actor, type ActorType, type Match, type Tagged } from "./actor.ts";

type Written = {
  writer: Actor;
  /** To the reporter: an answer that reaches them, at once or by a release. */
  what: "to support" | "to the reporter" | "held";
  /**
   * Who it tags. Left out: a message to support is for support, and an answer needs nothing back. What is held is for a human, and
   * its tags count once it's released.
   */
  to?: Tagged[] | undefined;
  /** Who can view it. */
  view: Match[];
  /** Who was expected before it. */
  before: Tagged[];
  /** Whether support has any agents, and any humans. */
  staffed: { agents: boolean; humans: boolean };
};

const everyone: ActorType[] = ["reporter", "agent support", "human support"];

/**
 * Who is expected after an entry (docs/design.md, "Who is expected next"): whoever acted isn't any more, whoever was tagged is, and
 * everyone else still is.
 */
export function expectedAfter({ writer, what, to, view, before, staffed }: Written): Tagged[] {
  // The reporter was answered, or needs nothing more. An agent's word on that never goes for a human.
  const settles = what !== "to support" || to?.length === 0;
  const acted = (m: Tagged) => matchesAny([m], writer) || (settles && m.type !== "reporter" && (writer.type === "human support" || (writer.type === "agent support" && m.type === "agent support")));

  const across: ActorType = writer.type === "agent support" ? "human support" : "agent support";
  const other: Tagged = { type: covers(view, [{ type: across }]) ? across : writer.type };
  const tagged: Tagged[] = what === "held" ? [{ type: "human support" }] : (to ?? (what === "to support" ? [other] : []));

  const next = [...before.filter((m) => !acted(m)), ...tagged.map((m) => inPlace(m, staffed))];
  const once = new Map(next.map((m) => [`${m.type} ${m.identity?.id ?? ""}`, m]));
  return [...once.values()].sort((a, b) => everyone.indexOf(a.type) - everyone.indexOf(b.type));
}

/** Humans in place of agents where support has none, and the other way round. */
function inPlace(m: Tagged, { agents, humans }: Written["staffed"]): Tagged {
  if (m.identity) return m;
  if (m.type === "agent support" && !agents && humans) return { type: "human support" };
  if (m.type === "human support" && !humans && agents) return { type: "agent support" };
  return m;
}
