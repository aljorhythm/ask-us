// Who someone is, and the matchers that say who may view an entry or is expected (docs/design.md).

/** Who vouches for someone, and their id there. */
export type Identity = { provider: string; id: string };

export type ActorType = "reporter" | "agent support" | "human support";

/**
 * Someone as they were when they wrote an entry. `ref` is a link to a reporter in the app. `session` is which of an agent's sessions it was, as
 * the agent says: never who it is, nor what it may do.
 */
export type Actor = { identity: Identity; type: ActorType; name?: string; role?: string; ref?: string; session?: string };

/** A partial actor: it matches whoever has every field it gives. */
export type Match = { type: ActorType; identity?: Identity };

/** Someone expected to act: anyone of a type, or one of support by name. */
export type Tagged = Match & { name?: string };

/** Two identities are the same when both parts are. */
export function sameIdentity(a: Identity, b: Identity): boolean {
  return a.provider === b.provider && a.id === b.id;
}

/** Whether any of the matchers matches the actor. */
export function matchesAny(matchers: Match[], actor: Actor): boolean {
  return matchers.some((m) => m.type === actor.type && (!m.identity || sameIdentity(m.identity, actor.identity)));
}

/** Whether everyone `view` matches is also matched by `shows`: what an actor may show, against what they want to. */
export function covers(shows: Match[], view: Match[]): boolean {
  return view.every((v) =>
    shows.some((s) => s.type === v.type && (!s.identity || (v.identity !== undefined && sameIdentity(s.identity, v.identity)))),
  );
}
