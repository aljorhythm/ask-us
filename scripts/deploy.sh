#!/usr/bin/env bash
# Deploys this commit of ask-us's own app to a Railway environment, and waits until the app there says it runs it.
#   scripts/deploy.sh production|preview          (docs/deploy.md; by hand: ask-us-deploy preview)
# Secrets come from Doppler (prd for production, stg for preview) into this script's environment, and go to Railway on
# stdin, never on a command line. By hand, it starts itself again under `doppler run`. In CI the job already has them.
set -euo pipefail
cd "$(dirname "$0")/.."
environment="${1:-}"
optional=""
case "$environment" in
  production) config=prd; secrets="GITHUB_CLIENT_ID GITHUB_CLIENT_SECRET"; optional="ASK_US_MASTER_KEY" ;;
  preview) config=stg; secrets="PREVIEW_PASSWORD" ;;
  *) echo "usage: $0 production|preview" >&2; exit 2 ;;
esac
if [ -z "${CI:-}" ] && [ -z "${ASK_US_SECRETS_INJECTED:-}" ]; then
  ASK_US_SECRETS_INJECTED=1 exec node scripts/doppler.mts --app ask-us --configs stg,prd "$config" run -- "$0" "$@"
fi
[ -z "$(git status --porcelain)" ] || { echo "Uncommitted changes: commit them first, so the app can say which commit it runs." >&2; exit 1; }
commit="$(git rev-parse HEAD)"
target=(--project 6f15a3b5-0172-40d8-8474-8d7817d24829 --environment "$environment" --service web)

for name in $optional; do
  [ -z "${!name:-}" ] || secrets="$secrets $name"
done
for name in $secrets; do
  [ -n "${!name:-}" ] || { echo "$name isn't in Doppler (ask-us, $config): see docs/deploy.md" >&2; exit 1; }
  printf %s "${!name}" | railway variable set "$name" --stdin --skip-deploys "${target[@]}" >/dev/null
done
railway variable set "ASK_US_COMMIT=$commit" --skip-deploys "${target[@]}" >/dev/null

url="$(railway variable list "${target[@]}" --json | node -p 'JSON.parse(require("fs").readFileSync(0, "utf8")).APP_URL')"
echo "Deploying ${commit:0:7} to $environment: $url"
railway up --ci "${target[@]}"

for _ in $(seq 60); do
  running="$(curl -fsS --max-time 5 "$url/health" 2>/dev/null || true)"
  case "$running" in *"$commit"*) echo "Live: $url runs ${commit:0:7}"; exit 0 ;; esac
  sleep 5
done
echo "$url doesn't run ${commit:0:7} after 5 minutes. Its last answer: ${running:-none}" >&2
exit 1
