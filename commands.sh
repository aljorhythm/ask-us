# ask-us commands: source this file, then use the ask-us-* commands from any directory.
#
#   source commands.sh && ask-us-help
#
# Safe to source into an interactive shell (zsh or bash): it only defines functions. Each command runs in a subshell
# from the repo folder, on the Node version in .nvmrc (via mise when it is installed).

if [ -n "${ZSH_VERSION:-}" ]; then
  eval 'ASK_US_ROOT=${${(%):-%x}:A:h}'
else
  ASK_US_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
fi
export ASK_US_ROOT

_ask_us_node() {
  if command -v mise >/dev/null; then mise exec "node@$(tr -d 'v \n' < "$ASK_US_ROOT/.nvmrc")" -- "$@"; else "$@"; fi
}

# ── develop ────────────────────────────────────────────────────────────────────────────────────────────────
ask-us-install() ( cd "$ASK_US_ROOT" && _ask_us_node npm ci && { [ -n "${CI:-}" ] || ask-us-skills-install; } && git config core.hooksPath .githooks )
ask-us-test()    ( cd "$ASK_US_ROOT" && _ask_us_node npx vitest run --dir test "$@" )
ask-us-examples() { ask-us-test examples -u "$@"; } # writes docs/examples again
ask-us-watch()   ( cd "$ASK_US_ROOT" && _ask_us_node npx vitest --dir test "$@" )
# Runs through scripts/heavy.mts: on a machine several sessions share, checks take turns.
ask-us-check()   ( cd "$ASK_US_ROOT" && _ask_us_node node scripts/heavy.mts npm run --silent check )
# To try, or to have tested from outside: in memory, with a stand-in app. What it prints is all a tester needs.
ask-us-dev()     ( cd "$ASK_US_ROOT" && _ask_us_node node scripts/dev.mts )
# ask-us's own app, on this computer: read its docs and tell its makers what is missing, from an agent. Kept in data/.
ask-us-app()     ( cd "$ASK_US_ROOT" && _ask_us_node npm run --silent build:web -- --logLevel warn && _ask_us_node node app/start.ts "$@" )
# The page at /app with hot reload, at localhost:5173/app/. It asks ask-us-app, so run that too.
ask-us-web()     ( cd "$ASK_US_ROOT" && _ask_us_node npx vite web )

# ── deploy ─────────────────────────────────────────────────────────────────────────────────────────────────
ask-us-deploy()  ( "$ASK_US_ROOT/scripts/deploy.sh" "$@" ) # this commit to preview: production deploys from main, in CI
ask-us-infra()   ( cd "$ASK_US_ROOT" && railway config "${1:-plan}" --environment "${2:-preview}" ) # plan or apply .railway/railway.ts
# Every Doppler call: always this project, whatever the machine's defaults are.
ask-us-doppler() { node "$ASK_US_ROOT/scripts/doppler.mts" --app ask-us --configs stg,prd "$@"; }
# A key for an agent on support in production, by the master key: a new agent, or a new key for the same one. It goes from ask-us into
# Doppler, and is never shown or on a command line.
ask-us-agent-key() (
  set -o pipefail
  name="${1:-}"
  case "$name" in ""|*[!A-Za-z0-9_-]*) echo "usage: ask-us-agent-key <name>" >&2; exit 2 ;; esac
  secret="ASK_US_AGENT_$(printf %s "$name" | tr 'a-z-' 'A-Z_')"
  # Kept only once it's there: a request that fails never replaces a key that works.
  key="$(ask-us-doppler prd run -- sh -c ': "${ASK_US_MASTER_KEY:?is not in Doppler: see docs/deploy.md}"
      printf "Authorization: Bearer %s" "$ASK_US_MASTER_KEY" | curl -fsS --max-time 30 -X PUT -H @- "https://web-production-577a64f3.up.railway.app/support/agents/$1"' sh "$name" \
    | sed -n 's/.*"key":"\([A-Za-z0-9_-]*\)".*/\1/p')" && [ -n "$key" ] || { echo "No key for $name: nothing was changed in Doppler." >&2; exit 1; }
  printf %s "$key" | ask-us-doppler prd secrets set "$secret" >/dev/null && echo "$name has a new key: $secret, in Doppler (prd)"
)
ask-us-secrets-check() ( # which are set: names, never values
  missing=0
  for want in stg:PREVIEW_PASSWORD prd:GITHUB_CLIENT_ID prd:GITHUB_CLIENT_SECRET prd:RAILWAY_TOKEN; do
    if ask-us-doppler "${want%%:*}" secrets --only-names --json 2>/dev/null | grep -q "\"${want#*:}\""; then echo "ok       $want"; else echo "missing  $want"; missing=1; fi
  done
  exit $missing
)

ask-us-todo()    ( cd "$ASK_US_ROOT" && _ask_us_node node scripts/todo.mts "$@" )

# ── agent skills ───────────────────────────────────────────────────────────────────────────────────────────
ask-us-skills()         ( cd "$ASK_US_ROOT" && _ask_us_node npx -y skills list )
ask-us-skills-install() ( cd "$ASK_US_ROOT" && _ask_us_node npx -y skills install --frozen-lockfile "$@" )
ask-us-skills-update()  ( cd "$ASK_US_ROOT" && _ask_us_node npx -y skills update -p -y )
ask-us-skills-own()     ( cd "$ASK_US_ROOT" && _ask_us_node npx -y skills add ./skills --skill '*' -a claude-code -y )

ask-us-help() {
  cat <<'USAGE'
ask-us commands (source commands.sh to get them):

  develop   ask-us-install          dependencies, agent skills, git hooks
            ask-us-test [file]      the tests once         ask-us-watch   again on every save
            ask-us-examples         write docs/examples again, from what ask-us answers now
            ask-us-check            lint, typecheck and tests, before pushing (the pre-push hook runs it)
            ask-us-dev              ask-us and a stand-in app on localhost:3000 and 3001 (PORT for others), in memory;
                                    what it prints is all a tester needs
            ask-us-app              ask-us's own app, on this computer: its docs, and telling its makers what's missing
            ask-us-web              the page at /app with hot reload, beside ask-us-app
            ask-us-todo             work items by status   (done: finished ones, owner: what waits on the owner)

  deploy    ask-us-deploy preview   this commit to the preview (docs/deploy.md; production deploys from main)
            ask-us-infra plan|apply preview|production   what .railway/railway.ts would change, or do it
            ask-us-agent-key <name> a production key for an agent on support, saved in Doppler (docs/deploy.md)
            ask-us-secrets-check    which secrets are set, by name       ask-us-doppler stg|prd <args>   Doppler, for this project

  skills    ask-us-skills           list                   ask-us-skills-install   restore from skills-lock.json
            ask-us-skills-own       copy ours again after editing skills/
            ask-us-skills-update    newer versions of the others
USAGE
}
