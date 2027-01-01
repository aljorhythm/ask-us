// What ask-us's own app runs on Railway, in each environment. docs/deploy.md says how to change it.
// A service or variable left out of this file is deleted when it's applied, so read the plan first.
// preserve(): the value is kept on Railway and never written here. scripts/deploy.sh sets those.
import { defineRailway, postgres, preserve, project, service } from "railway/iac";

const region = "sfo";

export default defineRailway((ctx) => {
  const production = ctx.environment === "production";

  const db = postgres("Postgres", {
    region,
    volume: { region, sizeMB: 5000, allowOnlineResize: true, alerts: { usage: { "80": {}, "95": {}, "100": {} } } },
  });
  db.deploy = { multiRegionConfig: { [region]: { numReplicas: 1 } } };
  db.networking = { privateNetworkEndpoint: "postgres" };

  const web = service("web", {
    build: { builder: "DOCKERFILE", dockerfilePath: "Dockerfile" },
    replicas: { [region]: 1 }, // one: a sign-in under way is kept in memory
    healthcheck: "/health", // it makes its tables before it listens, so a deploy that can't never takes over
    healthcheckTimeout: 120,
    env: {
      DATABASE_URL: "${{Postgres.DATABASE_URL}}",
      ASK_US_COMMIT: preserve(),
      ...(production
        ? {
            APP_URL: "https://web-production-577a64f3.up.railway.app",
            ASK_US_MAKERS: "1833207", // GitHub ids, which stay when a username changes: gh api users/<name> --jq .id
            ASK_US_PEOPLE: "", // who else may sign in: more ids, or "anyone"
            GITHUB_CLIENT_ID: preserve(),
            GITHUB_CLIENT_SECRET: preserve(),
            ASK_US_MASTER_KEY: preserve(), // optional: gives agents on support their keys
          }
        : {
            APP_URL: "https://web-preview-ef3dac42.up.railway.app",
            ASK_US_MAKERS: "sam",
            ASK_US_HELPERS: "kim", // on support too, where they're tagged by name
            ASK_US_PEOPLE: "mina",
            PREVIEW_PASSWORD: preserve(),
          }),
    },
  });

  return project("ask-us", { id: "6f15a3b5-0172-40d8-8474-8d7817d24829", variables: { managed: true }, resources: [db, web] });
});
