// The app on this computer only, with what was said kept in data/. Its sign-in is a stand-in: whoever you say you are.
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { add } from "../src/add.ts";
import { pgliteSql } from "../src/pglite.ts";
import { migrate } from "../src/migrate.ts";
import { supportPage } from "../src/page.ts";
import { askUsOn, listen } from "../src/server.ts";
import { List, Port, setting } from "../src/setting.ts";
import { ownApp } from "./app.ts";
import { fromOurPage } from "./web.ts";

const folder = fileURLToPath(new URL("../data", import.meta.url));
mkdirSync(folder, { recursive: true });
const sql = pgliteSql(new PGlite(folder));

const [command, name] = process.argv.slice(2);
if (command === "agent" && name) {
  await migrate(sql);
  console.log(await add(sql, ["agent", name, "--shows", "support,reporter"], () => Promise.reject(new Error("no password"))));
  await sql.close();
} else {
  const onSupport = setting("ASK_US_MAKERS", List, process.env.ASK_US_MAKERS ?? "sam");
  const makers = askUsOn(sql);
  const [maker = "sam"] = onSupport; // whoever opens the pages here, since it's this computer only
  const signedIn = (request: Request) => {
    const as = new URL(request.url).searchParams.get("as");
    return Promise.resolve(as ? { id: as, name: as } : undefined);
  };
  const port = setting("PORT", Port, process.env.PORT);
  const at = `http://localhost:${String(port)}`;
  const { close } = await listen(ownApp({ makers, onSupport, signedIn, page: supportPage({ at: "/app", app: "ask-us", icon: "/favicon.svg" }), browser: { signedIn: (request) => Promise.resolve(fromOurPage(request, at) ? { id: maker, name: maker } : undefined) }, mcp: `${at}/mcp?as=mina`, open: true }), port, "127.0.0.1");
  console.log(`ask-us's own app, on this computer only. What is said is kept in data/.

  As someone adding ask-us to their app    claude mcp add --transport http ask-us '${at}/mcp?as=mina'
  As one of its makers                     claude mcp add --transport http ask-us-support '${at}/mcp?as=${maker}'
  What people told them, in a browser      ${at}/app

Any name will do in place of mina. ASK_US_MAKERS says who its makers are (${onSupport.join(",")}).`);
  for (const signal of ["SIGTERM", "SIGINT"]) process.once(signal, () => void close().then(makers.close));
}
