// What a version tag has to match before it's published, and what is told about it.
import { expect, test } from "vitest";
import { notes } from "../scripts/release.mts";

const changes = `# What changed

## 0.3.0

Two things.

- **One.**

## 0.2.0

Older.
`;
const at = (version: string) => ({ version, packages: { "": { version } } });

test("a tag's version is the package's, and its notes are that version's part", () => {
  expect(notes("v0.3.0", at("0.3.0"), at("0.3.0"), changes)).toBe("Two things.\n\n- **One.**");
  expect(notes("v0.2.0", at("0.2.0"), at("0.2.0"), changes)).toBe("Older.");
});

test("a tag that differs from the package, or a version with no notes, is refused", () => {
  expect(() => notes("v0.3.0", at("0.2.0"), at("0.2.0"), changes)).toThrow("package.json says 0.2.0, and the tag is v0.3.0");
  expect(() => notes("v0.3.0", at("0.3.0"), at("0.2.0"), changes)).toThrow("package-lock.json says 0.2.0");
  expect(() => notes("v0.4.0", at("0.4.0"), at("0.4.0"), changes)).toThrow("CHANGELOG.md says nothing about 0.4.0");
  expect(() => notes("v0.4.0", at("0.4.0"), at("0.4.0"), `${changes}\n## 0.4.0\n\n`)).toThrow("CHANGELOG.md says nothing about 0.4.0");
  // Another version that only starts the same, or has a dot where anything would match.
  expect(() => notes("v0.3", at("0.3"), at("0.3"), changes)).toThrow("CHANGELOG.md says nothing about 0.3");
});
