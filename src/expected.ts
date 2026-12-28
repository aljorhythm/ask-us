import type { ActorType, Match } from "./actor.ts";

type Written = {
  writer: ActorType;
  /** Who can view the entry, once the gate has decided. */
  view: Match[];
  held: boolean;
  /** Who was expected before it. */
  before: Match[];
  /** Whether support has any agents, and any humans. */
  staffed: { agents: boolean; humans: boolean };
};

const isReporter = (m: Match) => m.type === "reporter";

/** Who is expected after an entry (docs/design.md, "Who is expected next"). */
export function expectedAfter({ writer, view, held, before, staffed }: Written): Match[] {
  const agents: Match[] = [{ type: staffed.agents || !staffed.humans ? "agent support" : "human support" }];
  const humans: Match[] = [{ type: staffed.humans || !staffed.agents ? "human support" : "agent support" }];
  if (writer === "reporter") return agents;
  if (held) return [{ type: "human support" }];
  if (view.some(isReporter)) return [{ type: "reporter" }];
  if (before.some(isReporter)) return before;
  return writer === "agent support" ? humans : agents;
}
