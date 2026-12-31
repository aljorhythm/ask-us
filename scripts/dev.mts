// ask-us to try, or to have tested from outside: Postgres in memory, gone when it stops, a stand-in app in front of it, and
// two agents and two humans on support. What it prints is all a tester needs, and says nothing of what's inside.
import { PGlite } from "@electric-sql/pglite";
import { add } from "../src/add.ts";
import { migrate } from "../src/migrate.ts";
import { askUsMcp } from "../src/mcp.ts";
import { askUsProxy } from "../src/proxy.ts";
import { listen, serve } from "../src/server.ts";
import { pgliteSql } from "../test/pglite.ts";

const password = "only-for-dev";
const sql = pgliteSql(new PGlite());
await migrate(sql);
const more = (...args: string[]) => add(sql, args, () => Promise.resolve(password));
const key = await more("app");
const helper = await more("agent", "helper", "--shows", "support,reporter");
const trainee = await more("agent", "trainee");
await more("human", "sam", "--shows", "support,reporter");
await more("human", "kim");

const promise = /[$€£] ?\d|\btomorrow\b|\bnext (?:week|month)\b|\b(?:by|on|before|until|within|in) (?:\d|(?:an?|two|three|a few) (?:hour|day|week|month)|(?:mon|tues|wednes|thurs|fri|satur|sun)day)/i;
const first = Number(process.env.PORT ?? 3000);
const ask = await serve(sql, first, {
  check: (answer) => Promise.resolve(promise.test(answer.text ?? "") ? { passed: false, why: "seems to promise a day, a time or a price" } : { passed: true }),
});

/** Whoever signs in with a username and the password is that person. */
const signedIn = (request: Request) => {
  const [name = "", given] = Buffer.from(request.headers.get("authorization")?.replace(/^Basic /, "") ?? "", "base64").toString("utf8").split(":");
  return given === password ? { id: name, name } : undefined;
};
const copy = { url: `http://localhost:${String(ask.port)}`, key, reporter: signedIn };
const [proxy, mcp] = [askUsProxy(copy), askUsMcp(copy)];
const app = await listen((request) => (new URL(request.url).pathname === "/mcp" ? mcp(request) : proxy(request)), first && first + 1);

const at = { ask: `http://localhost:${String(ask.port)}`, app: `http://localhost:${String(app.port)}/ask-us` };
console.log(`# ask-us, to test

People using an app say what is missing or broken. Support, agents and humans, answers. The answer comes back to them.
Everything here is made up, and gone when it stops. The API describes itself: ${at.ask}/openapi.json

## As someone using the app

The app is at ${at.app}, and passes on GET and POST /threads, GET /threads/{id} and POST /threads/{id}/log.
Sign in as anyone: a username you make up, and the password ${password}. A new username is a new person.

    curl -u mina:${password} ${at.app}/threads -d '{"id":"'$(uuidgen)'","text":"My chart is empty."}'
    curl -u mina:${password} '${at.app}/threads?news=true'

An agent can use MCP instead: http://localhost:${String(app.port)}/mcp, with the same sign-in.

## As support

ask-us is at ${at.ask}.

    helper    an agent, may answer      Authorization: Bearer ${helper}
    trainee   an agent, may not         Authorization: Bearer ${trainee}
    sam       a human, may answer       curl -u sam:${password}
    kim       a human, may not          curl -u kim:${password}

    curl -u sam:${password} '${at.ask}/threads?waitingOn=me'

An answer from helper needs approval from a human if it seems to promise a day, a time or a price ("by Friday", "in 2 days", "$5"), and goes out otherwise.

## As the app itself

For what its own code does, such as deleting someone who has left:

    curl -X DELETE -H 'Authorization: Bearer ${key}' -H 'Ask-Us-Reporter: id=mina' ${at.ask}/reporter
`);
