// ask-us to try things on: Postgres in memory, gone when it stops, with an app, an agent and a human added.
import { PGlite } from "@electric-sql/pglite";
import { add } from "../src/add.ts";
import { migrate } from "../src/migrate.ts";
import { serve } from "../src/server.ts";
import { pgliteSql } from "../test/pglite.ts";

const sql = pgliteSql(new PGlite());
await migrate(sql);
const promise = /\d|\$|(mon|tues|wednes|thurs|fri|satur|sun)day|tomorrow|week|month/i;
const password = () => Promise.resolve("only-for-dev");
const app = await add(sql, ["app"], password);
const helper = await add(sql, ["agent", "helper", "--shows", "support,reporter"], password);
await add(sql, ["human", "sam", "--shows", "support,reporter"], password);
const { port } = await serve(sql, Number(process.env.PORT ?? 3000), { check: (answer) => Promise.resolve(promise.test(answer.text ?? "") ? { passed: false, why: "names a day, a time or a price" } : { passed: true }) });

console.log(`ask-us is at http://localhost:${String(port)}, and forgets everything when it stops.

  the app, for a reporter   curl -H 'Authorization: Bearer ${app}' -H 'Ask-Us-Reporter: id=u2&name=Mina' localhost:${String(port)}/threads
  helper, an agent          curl -H 'Authorization: Bearer ${helper}' 'localhost:${String(port)}/threads?expectedActor=me'
  sam, a human              curl -u sam:only-for-dev 'localhost:${String(port)}/threads?expectedActor=me'`);
