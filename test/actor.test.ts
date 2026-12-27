import { describe, expect, test } from "vitest";
import { covers, matchesAny, type Actor, type Match } from "../src/actor.ts";

const sam: Actor = { identity: { provider: "ask-us", id: "h_1" }, type: "human support", name: "Sam" };
const lee: Actor = { identity: { provider: "ask-us", id: "h_2" }, type: "human support", name: "Lee" };
const mina: Actor = { identity: { provider: "app", id: "h_1" }, type: "reporter", name: "Mina" };

const reporter: Match = { type: "reporter" };
const agents: Match = { type: "agent support" };
const humans: Match = { type: "human support" };
const onlySam: Match = { type: "human support", identity: sam.identity };

describe("who a matcher matches", () => {
  test("a type matches everyone of that type, and nobody else", () => {
    expect(matchesAny([humans], sam)).toBe(true);
    expect(matchesAny([humans], lee)).toBe(true);
    expect(matchesAny([humans], mina)).toBe(false);
  });

  test("an identity matches that actor only", () => {
    expect(matchesAny([onlySam], sam)).toBe(true);
    expect(matchesAny([onlySam], lee)).toBe(false);
  });

  test("the same id from another provider is someone else", () => {
    expect(matchesAny([{ type: "reporter", identity: sam.identity }], mina)).toBe(false);
  });

  test("an empty list matches nobody", () => {
    expect(matchesAny([], sam)).toBe(false);
  });
});

describe("what an actor may show, and to whom", () => {
  test("support that may not answer can't show the reporter anything", () => {
    expect(covers([agents, humans], [agents, humans])).toBe(true);
    expect(covers([agents, humans], [humans, reporter])).toBe(false);
  });

  test("showing fewer people than allowed is fine", () => {
    expect(covers([agents, humans], [onlySam])).toBe(true);
  });

  test("showing more people than allowed is not", () => {
    expect(covers([onlySam], [humans])).toBe(false);
  });
});
