// The app as it's hosted: on a Postgres, with a real sign-in. docs/deploy.md says what each setting is.
import pg from "pg";
import { migrate } from "../src/migrate.ts";
import { supportPage } from "../src/page.ts";
import { askUsOn, listen } from "../src/server.ts";
import { poolSql } from "../src/sql.ts";
import { ownApp } from "./app.ts";
import { settings } from "./settings.ts";
import { signIn } from "./sign-in.ts";

const { database, at, port, commit, onSupport, helpers, letIn, open, masterKey, provider } = settings(process.env);
const sql = poolSql(new pg.Pool({ connectionString: database }));
await migrate(sql);
const makers = askUsOn(sql, { masterKey });
const { close } = await listen(ownApp({ makers, onSupport, helpers, commit, mcp: `${at}/mcp`, open, page: supportPage({ at: "/app", app: "ask-us", icon: "/favicon.svg", signOut: "/sign-out" }), ...(await signIn({ sql, at, provider, letIn })) }), port);
console.log(`ask-us's own app, at ${at}, commit ${commit}`);
for (const signal of ["SIGTERM", "SIGINT"]) process.once(signal, () => void close().then(makers.close));
