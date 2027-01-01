// A docs page in parts, each under its heading: an agent is shown only the start of an answer that is too long.

type Heading = { at: number; depth: number; title: string };

/** As GitHub makes the end of a link to a heading: "Who's who" is whos-who. */
const slug = (title: string) => title.trim().toLowerCase().replace(/[^\w\s-]/g, "").replace(/\s/g, "-");

/** Its headings below the title. A # in a block of code is a comment. */
function headings(lines: string[]): Heading[] {
  let code = false;
  return lines.flatMap((line, at) => {
    if (/^\s*```/.test(line)) code = !code;
    const [, marks, title] = code ? [] : /^(#{2,}) (.+)$/.exec(line) ?? [];
    return marks && title ? [{ at, depth: marks.length, title }] : [];
  });
}

const list = (found: Heading[]) => found.map(({ depth, title }) => `${"  ".repeat(depth - 2)}- ${title}`).join("\n");

/** What a page says before its first part, and a list of its parts. */
export function contents(text: string): string {
  const lines = text.split("\n");
  const found = headings(lines);
  return `${lines.slice(0, found[0]?.at).join("\n").trim()}\n\nIts parts:\n${list(found)}`;
}

/** One part, with the parts inside it, by its heading or the end of a link to it. */
export function part(text: string, name: string): string | undefined {
  const lines = text.split("\n");
  const found = headings(lines);
  const here = found.find(({ title }) => slug(title) === slug(name));
  if (!here) return undefined;
  const next = found.find(({ at, depth }) => at > here.at && depth <= here.depth);
  return lines.slice(here.at, next?.at).join("\n").trim();
}
