import { expect, test } from "vitest";
import type { Actor, Tagged } from "../src/actor.ts";
import { expectedAfter, support } from "../src/expected.ts";

const one = (type: "agent support" | "human support", name: string) => ({ type, identity: { provider: "ask-us", id: name }, name });
const Mina: Actor = { type: "reporter", identity: { provider: "app", id: "u2" }, name: "Mina" };
const someone = { helper: one("agent support", "helper"), triage: one("agent support", "triage"), Sam: one("human support", "Sam"), Kim: one("human support", "Kim") };
const who = { reporter: [{ type: "reporter" }], support, "a human": [{ type: "human support" }], helper: [someone.helper], triage: [someone.triage], Sam: [someone.Sam], Kim: [someone.Kim] } satisfies Record<string, Tagged[]>;
type Who = keyof typeof who;
const as = (names: Who[]): Tagged[] => names.flatMap((name) => who[name]);
const writers = { Mina, ...someone };
const sorted = (all: Tagged[]) => all.map((m) => `${m.type} ${m.name ?? ""}`).sort();

test.each<[keyof typeof writers, "message" | "answer" | "held" | "note", Who[] | undefined, Who[], Who[]]>([
  // writer, what, who they tag, expected before, expected after
  // The reporter's is for support, or whoever they tag. Whoever support still has expected stays.
  ["Mina", "message", undefined, [], ["support"]],
  ["Mina", "message", undefined, ["reporter", "Sam"], ["support", "Sam"]],
  ["Mina", "message", ["Sam"], ["reporter"], ["Sam"]],
  ["Mina", "message", ["Sam", "support"], [], ["Sam", "support"]],
  ["Mina", "message", [], ["reporter"], []],
  ["Mina", "message", [], ["support"], ["support"]],

  // An answer acts for all of support, and needs nothing back unless it says so.
  ["helper", "answer", undefined, ["support"], []],
  ["helper", "answer", undefined, ["support", "triage"], []],
  ["helper", "answer", ["reporter"], ["support"], ["reporter"]],
  ["helper", "answer", ["Sam"], ["support"], ["Sam"]],
  ["Sam", "answer", undefined, ["support", "Sam", "Kim", "helper"], []],
  ["Sam", "answer", ["Kim"], ["Sam", "Kim"], ["Kim"]],
  // Except that an agent's never does for a human who was tagged by name.
  ["helper", "answer", undefined, ["support", "Sam"], ["Sam"]],
  ["helper", "note", [], ["support", "Sam"], ["Sam"]],
  ["Sam", "note", [], ["support", "Sam", "helper", "reporter"], ["reporter"]],

  // A note that tags someone hands the thread on, and one that tags nobody changes nothing.
  ["helper", "note", ["Sam"], ["support"], ["Sam"]],
  ["helper", "note", ["Sam"], ["helper", "Kim"], ["Sam", "Kim"]],
  ["Sam", "note", ["helper"], ["Sam", "reporter"], ["helper", "reporter"]],
  ["Sam", "note", ["support"], ["Sam"], ["support"]],
  ["helper", "note", undefined, ["support"], ["support"]],
  ["Sam", "note", undefined, ["Sam", "reporter"], ["Sam", "reporter"]],

  // What is held is for a human. Its tags wait too.
  ["helper", "held", undefined, ["support"], ["a human"]],
  ["helper", "held", ["reporter", "Kim"], ["helper", "Sam"], ["a human", "Sam"]],
])("%s writes, %s, tagging %j, with %j expected: then %j", (writer, what, to, before, after) => {
  expect(sorted(expectedAfter({ writer: writers[writer], what, to: to && as(to), before: as(before), waiting: what === "held" }))).toEqual(sorted(as(after)));
});

test("while a held answer waits, a human is expected, whatever an agent does", () => {
  for (const [what, to] of [["note", []], ["note", as(["triage"])], ["note", undefined], ["held", undefined]] as const) {
    expect(expectedAfter({ writer: someone.helper, what, to: to && [...to], before: as(["a human"]), waiting: true })).toContainEqual({ type: "human support" });
  }
});
