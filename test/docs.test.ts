import { expect, test } from "vitest";
import { contents, part } from "../app/docs.ts";

const page = `# How it works

What it's for.

## Approval

Some wait.

### The check

\`\`\`bash
# not a heading
\`\`\`

## Who's who

People.
`;

test("a page's contents: what it says first, then every heading, and not a comment in code", () => {
  expect(contents(page)).toBe("# How it works\n\nWhat it's for.\n\nIts parts:\n- Approval\n  - The check\n- Who's who");
});

test("one part of a page, with the parts inside it, by its heading or the end of a link to it", () => {
  const approval = "## Approval\n\nSome wait.\n\n### The check\n\n```bash\n# not a heading\n```";
  expect(part(page, "Approval")).toBe(approval);
  expect(part(page, " approval ")).toBe(approval);
  expect(part(page, "the-check")).toBe("### The check\n\n```bash\n# not a heading\n```");
  expect(part(page, "#whos-who")).toBe("## Who's who\n\nPeople.");
});

test("a part that isn't there is nothing", () => {
  expect(part(page, "Refunds")).toBeUndefined();
  expect(part(page, "")).toBeUndefined();
});
