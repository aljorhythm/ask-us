import { expect, test } from "vitest";
import type { Match } from "../src/actor.ts";
import { expectedAfter } from "../src/expected.ts";

const reporter: Match = { type: "reporter" };
const agents: Match = { type: "agent support" };
const humans: Match = { type: "human support" };
const everyone = [reporter, agents, humans];
const support = [agents, humans];
const staffed = { agents: true, humans: true };

test("the reporter writes: agent support is expected", () => {
  expect(expectedAfter({ writer: "reporter", view: everyone, held: false, before: [], staffed })).toEqual([agents]);
});

test("support writes to the reporter: the reporter is expected", () => {
  expect(expectedAfter({ writer: "human support", view: everyone, held: false, before: [humans], staffed })).toEqual([reporter]);
});

test("an answer is held: human support is expected", () => {
  expect(expectedAfter({ writer: "agent support", view: support, held: true, before: [agents], staffed })).toEqual([humans]);
});

test("support writes to support: the other side of support is expected", () => {
  expect(expectedAfter({ writer: "agent support", view: support, held: false, before: [agents], staffed })).toEqual([humans]);
  expect(expectedAfter({ writer: "human support", view: support, held: false, before: [humans], staffed })).toEqual([agents]);
});

test("a remark between support doesn't take the turn from the reporter", () => {
  expect(expectedAfter({ writer: "human support", view: support, held: false, before: [reporter], staffed })).toEqual([reporter]);
});

test("where support has no agents, humans are expected in their place, and the other way round", () => {
  expect(expectedAfter({ writer: "reporter", view: everyone, held: false, before: [], staffed: { agents: false, humans: true } })).toEqual([humans]);
  expect(expectedAfter({ writer: "agent support", view: support, held: false, before: [agents], staffed: { agents: true, humans: false } })).toEqual([agents]);
});
