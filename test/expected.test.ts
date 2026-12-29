import { expect, test } from "vitest";
import type { Actor, Tagged } from "../src/actor.ts";
import { expectedAfter } from "../src/expected.ts";

const support = (type: "agent support" | "human support", name: string) => ({ type, identity: { provider: "ask-us", id: name }, name });
const Mina: Actor = { type: "reporter", identity: { provider: "app", id: "u2" }, name: "Mina" };
const someone = { helper: support("agent support", "helper"), triage: support("agent support", "triage"), Sam: support("human support", "Sam"), Kim: support("human support", "Kim") };
const who = { reporter: { type: "reporter" }, agents: { type: "agent support" }, humans: { type: "human support" }, ...someone } satisfies Record<string, Tagged>;
type Who = keyof typeof who;
const as = (names: Who[]): Tagged[] => names.map((name) => who[name]);
const writers = { Mina, ...someone };
const view = as(["reporter", "agents", "humans"]);
const staffed = { agents: true, humans: true };

// Whoever acted isn't expected any more, whoever was tagged is, and everyone else still is.
test.each<[keyof typeof writers, "to support" | "to the reporter" | "held", Who[] | undefined, Who[], Who[]]>([
  // writer, what, who they tag, expected before, expected after
  ["Mina", "to support", undefined, [], ["agents"]],
  ["Mina", "to support", undefined, ["reporter"], ["agents"]],
  ["Mina", "to support", undefined, ["humans"], ["agents", "humans"]],
  ["Mina", "to support", ["Sam"], [], ["Sam"]],
  ["Mina", "to support", ["Sam"], ["Sam"], ["Sam"]],
  ["Mina", "to support", ["helper"], ["reporter", "Sam"], ["helper", "Sam"]],
  ["Mina", "to support", [], ["reporter"], []],
  ["Mina", "to support", [], ["humans"], ["humans"]],

  ["helper", "to support", undefined, ["agents"], ["humans"]],
  ["helper", "to support", undefined, ["reporter", "triage"], ["reporter", "triage", "humans"]],
  ["helper", "to support", ["triage"], ["agents"], ["triage"]],
  ["helper", "to support", ["Sam"], ["helper"], ["Sam"]],
  ["helper", "to support", [], ["agents", "triage", "Sam"], ["Sam"]],
  ["Sam", "to support", undefined, ["humans"], ["agents"]],
  ["Sam", "to support", undefined, ["Sam", "Kim"], ["agents", "Kim"]],
  ["Sam", "to support", [], ["reporter", "agents", "humans", "Kim"], ["reporter"]],

  ["helper", "held", undefined, ["agents"], ["humans"]],
  // Its tags wait for a human too.
  ["helper", "held", ["reporter", "Kim"], ["helper"], ["humans"]],

  // An answer needs nothing back, unless its writer says so.
  ["helper", "to the reporter", undefined, ["agents"], []],
  ["helper", "to the reporter", undefined, ["helper", "triage"], []],
  ["helper", "to the reporter", undefined, ["agents", "humans", "Sam"], ["humans", "Sam"]],
  ["helper", "to the reporter", ["reporter"], ["agents"], ["reporter"]],
  ["Sam", "to the reporter", undefined, ["agents", "humans", "Kim", "helper"], []],
  ["Sam", "to the reporter", ["Kim"], ["humans", "Kim"], ["Kim"]],
  ["Sam", "to the reporter", ["reporter", "helper"], ["Sam"], ["reporter", "helper"]],
])("%s writes, %s, tagging %j, with %j expected: then %j", (writer, what, to, before, after) => {
  expect(expectedAfter({ writer: writers[writer], what, to: to && as(to), view, before: as(before), staffed })).toEqual(as(after));
});

test("where support has no agents, humans are expected in their place, and the other way round", () => {
  const nobodyElse = { agents: false, humans: true };
  expect(expectedAfter({ writer: Mina, what: "to support", view, before: [], staffed: nobodyElse })).toEqual(as(["humans"]));
  expect(expectedAfter({ writer: Mina, what: "to support", view, to: as(["agents", "Sam"]), before: [], staffed: nobodyElse })).toEqual(as(["humans", "Sam"]));
  expect(expectedAfter({ writer: who.helper, what: "to support", view, before: as(["agents"]), staffed: { agents: true, humans: false } })).toEqual(as(["agents"]));
});
