---
status: now
owner: Be at the computer for it: three things are made in your browser, and the first sign-in is yours
---

# Production's first deploy, from a computer with a browser

Everything else is there: the Railway project, the Doppler project, GitHub's `production` environment, and the deploy job, which only warns until
three secrets exist ([deploying](../docs/deploy.md)). They can only be made on websites, signed in as the owner. An agent that can drive the
owner's browser can do it with them.

**A secret never goes into a conversation, a screenshot or a file.** Press the site's copy button, then run the command, which takes the value
from the clipboard (`pbpaste` on a Mac, `wl-paste` or `xclip -o -selection clipboard` on Linux). Doppler prints what it saves, so its output is
thrown away. An agent takes no screenshot, and doesn't read the page, while a secret is on it.

Needs `doppler login`, `gh auth login`, and `source commands.sh` in this repository.

1. **The GitHub OAuth App,** at https://github.com/settings/applications/new:
   - Name: `ask-us`
   - Homepage URL: `https://web-production-577a64f3.up.railway.app`
   - Authorization callback URL: `https://web-production-577a64f3.up.railway.app/oauth/callback`
   - Device Flow: off

   Copy its Client ID, then:

   ```bash
   pbpaste | tr -d '\n' | doppler secrets set GITHUB_CLIENT_ID --project ask-us --config prd >/dev/null
   ```

   Press "Generate a new client secret" and copy it. It's shown once:

   ```bash
   pbpaste | tr -d '\n' | doppler secrets set GITHUB_CLIENT_SECRET --project ask-us --config prd >/dev/null
   ```

2. **The Railway token,** at https://railway.com/project/6f15a3b5-0172-40d8-8474-8d7817d24829/settings/tokens: name `github-actions`, environment
   `production`. Copy it. It's shown once:

   ```bash
   pbpaste | tr -d '\n' | doppler secrets set RAILWAY_TOKEN --project ask-us --config prd >/dev/null
   ```

3. **Check,** by name only: `ask-us-secrets-check` says `ok` four times. Copy something else, so the clipboard no longer has the token.
4. **Deploy:** run the last `main` workflow again, and wait for it:

   ```bash
   id=$(gh run list --branch main --workflow CI --limit 1 --json databaseId --jq '.[0].databaseId')
   gh run rerun "$id" && gh run watch "$id" --exit-status
   curl -s https://web-production-577a64f3.up.railway.app/health      # {"ok":true,"commit":"<main's latest>"}
   ```

5. **Sign in with GitHub for the first time.** Only tests have done it so far:

   ```bash
   claude mcp add --transport http ask-us https://web-production-577a64f3.up.railway.app/mcp
   ```

   In Claude Code, `/mcp`, `ask-us`, Authenticate. The page asks whether to let Claude Code in, then GitHub asks. Back in Claude Code there are seven
   tools, as the owner is one of the makers: `read_docs`, `tell_the_makers`, `any_news`, and four that start with `support_`.
6. **Try it:** "tell ask-us's makers that this is the first message", then "is anything waiting for me?", answer it, and "any news?".

**If something is wrong:** GitHub says the `redirect_uri` is wrong when the callback isn't exactly the one above. `ask-us isn't open to everyone yet`
means that the account isn't in `ASK_US_MAKERS` ([.railway/railway.ts](../.railway/railway.ts)). For the rest:
`railway logs --service web --environment production`.

When it works, delete this file in a PR that also adds the day to the record in [deploying](../docs/deploy.md), and says what went wrong, if anything.
