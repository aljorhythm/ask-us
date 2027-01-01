# Deploying ask-us's own app

Where [ask-us's own app](../app/app.ts) is hosted, and how to change it or set it up again. Secrets are listed by name, never by value.
An app that uses ask-us needs none of this: [it runs inside the app](adding-it.md).

| Environment | Address | Signs in with | Deployed by |
| --- | --- | --- | --- |
| `production` | https://web-production-577a64f3.up.railway.app | GitHub | every merge to `main` that changes what it serves, in CI |
| `preview` | https://web-preview-ef3dac42.up.railway.app | made-up people, mina, sam and kim, and a password | `ask-us-deploy preview`, by hand |

- **Railway,** project `ask-us`: `web` and its own `Postgres` in each environment, all in [.railway/railway.ts](../.railway/railway.ts).
- **Who may use production** is there too, by GitHub id: `ASK_US_MAKERS`, who answer and see every thread, `ASK_US_HELPERS`, who
  answer where they're tagged by name (left out while there are none), and `ASK_US_PEOPLE`, who else may sign in. `anyone` opens
  it to everyone. Whoever is taken off is out as soon as that's applied.
- **Reading and answering in a browser:** `<address>/app`, for makers and helpers, with the same sign-in. It has what waits for them, every thread they
  reach, and each one whole. There they answer, and approve what an agent wrote. Notes to others on support go through their agent. The home page at `/` is for people who add ask-us to an app.
- **Connecting an agent:** `claude mcp add --transport http ask-us <address>/mcp`. It opens the browser to sign in, and lasts 90 days.

## Secrets

| Secret | Doppler config | What it is |
| --- | --- | --- |
| `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` | `prd` | the GitHub OAuth App that people sign in with |
| `ASK_US_MASTER_KEY` | `prd` | optional: gives [agents on support](#an-agent-on-support) their keys, and opens nothing else |
| `ASK_US_AGENT_<NAME>` | `prd` | an agent's own key, saved by `ask-us-agent-key`. The app never reads it |
| `RAILWAY_TOKEN` | `prd` | a Railway project token, for `production` only |
| `PREVIEW_PASSWORD` | `stg` | what it takes to sign in to the preview |
| `DOPPLER_TOKEN` | none: in GitHub's `production` environment | reads `prd`, and nothing else. Only `main` can use it |

`GITHUB_CLIENT_ID` isn't a secret: whoever signs in sees it. It's kept with its secret so that both are set in one place, with no change to the code.

`ask-us-secrets-check` says which are set. Until `prd` has GitHub's two and Railway's, a merge to `main` runs the checks, and the deploy job only warns.

## What only the owner can do

1. **The GitHub OAuth App:** GitHub, Settings, Developer settings, OAuth Apps, New. Homepage: production's address. Callback: the same, with
   `/oauth/callback`.
2. **The Railway token:** the project's Settings, Tokens, environment `production`.
3. **Save the three** in Doppler, project `ask-us`, config `prd`, on its site or here, where each asks for the value:

   ```bash
   doppler secrets set GITHUB_CLIENT_ID --project ask-us --config prd
   doppler secrets set GITHUB_CLIENT_SECRET --project ask-us --config prd
   doppler secrets set RAILWAY_TOKEN --project ask-us --config prd
   ```

Then the next merge deploys, or run the last `main` workflow again.

## Everyday

- **Change what runs there:** edit `.railway/railway.ts`, read `ask-us-infra plan production`, then `ask-us-infra apply production`. What is
  left out of the file is deleted, so stop if the plan says "destroy". A deploy doesn't apply it.
- **Logs:** `railway logs --service web --environment production`.
- **Roll back:** revert the commit on `main`. That doesn't undo a change to the tables.

### An agent on support

It has a key of its own, and uses the API at `/support`. The master key gives it that key, so nobody opens the container or the database.

1. **Once:** make the master key. Nobody sees it. The next deploy sets it.

   ```bash
   openssl rand -hex 32 | tr -d '\n' | ask-us-doppler prd secrets set ASK_US_MASTER_KEY >/dev/null
   ```

2. **For each agent:** `ask-us-agent-key helper`. Its key goes into Doppler as `ASK_US_AGENT_HELPER`. Again gives it a new one, and the one
   before stops working.
3. **To take its key away:** `DELETE /support/agents/helper`, with the master key. It stays on support, and what it wrote stays.

All of its answers wait for a human's approval, since this app has no `check` yet. **To change the master key,** make a new one and deploy. The
agents' keys go on working. To have none, take it out of Doppler and run
`railway variable delete ASK_US_MASTER_KEY --service web --environment production`.

## Record: the first setup, 2027-01-01

1. `railway init --name ask-us`, `railway add --database postgres`, `railway add --service web`, then
   `railway environment new preview --duplicate production` while production had no secrets to copy, and `railway domain` in both.
2. `doppler projects create ask-us`, and a `PREVIEW_PASSWORD` from `openssl rand -hex 16`, piped in.
3. `.railway/railway.ts`, planned and applied to both: nothing deleted.
4. GitHub's `production` environment, for `main` only, with a `DOPPLER_TOKEN` that reads `prd`.
5. `ask-us-deploy preview`. On it, in a browser and with an MCP client: signed in as both people, one asked, the other answered, and the answer
   came back.

6. **Production's first deploy:** the three secrets, then the last `main` workflow again, and it was up the first time. The owner signed in first,
   through a connector on claude.ai, and sent the first message. `helper`, an agent on support, answered it, the owner approved that, and it came
   back. Nothing went wrong. A session that was open before the sign-in didn't have the tools: start another.

Railway's CLI, signed in as a person, may not make a project token ("Not Authorized"): that's why it's the owner's step.
