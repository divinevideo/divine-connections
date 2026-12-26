#!/usr/bin/env bash
# ABOUTME: Stages one complete publishing OAuth pair as a new, undeployed Worker version.
# ABOUTME: Keeps secret values in hidden input and JSON stdin, with no activation.
set +x
set -euo pipefail
case "${1:-}" in
  youtube) id_key=GOOGLE_CLIENT_ID; secret_key=GOOGLE_CLIENT_SECRET ;;
  tiktok) id_key=TIKTOK_CLIENT_KEY; secret_key=TIKTOK_CLIENT_SECRET ;;
  snapchat) id_key=SNAPCHAT_CLIENT_ID; secret_key=SNAPCHAT_CLIENT_SECRET ;;
  *) echo 'Usage: bash scripts/install-publishing-secrets.sh youtube|tiktok|snapchat' >&2; exit 1 ;;
esac
# Credentials only reach the Wrangler this checkout locks, so verify it before prompting.
repo_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
if ! wrangler_check="$(node -e 'const fs=require("node:fs");const root=process.argv[1];const locked=JSON.parse(fs.readFileSync(root+"/package-lock.json","utf8")).packages["node_modules/wrangler"].version;let installed="none";try{installed=JSON.parse(fs.readFileSync(root+"/node_modules/wrangler/package.json","utf8")).version}catch{}if(installed!==locked||!fs.existsSync(root+"/node_modules/.bin/wrangler")){process.stdout.write("This checkout needs wrangler "+locked+" but has "+installed+". Run npm ci (with dev dependencies) in "+root+" first.");process.exit(1)}' "$repo_root" 2>/dev/null)"; then
  echo "${wrangler_check:-Could not verify the locked Wrangler. Run npm ci (with dev dependencies) first.}" >&2
  exit 1
fi
# Capture the full pair before any write. Blank or interrupted input aborts.
printf 'Enter %s (hidden): ' "$id_key" >&2
IFS= read -r -s client_id || { echo 'Installation cancelled: complete pair required.' >&2; exit 1; }
printf '\nEnter %s (hidden): ' "$secret_key" >&2
IFS= read -r -s client_secret || { echo 'Installation cancelled: complete pair required.' >&2; exit 1; }
printf '\n' >&2
if [[ -z "$client_id" || -z "$client_secret" ]]; then
  echo 'Installation cancelled: complete nonempty pair required.' >&2
  exit 1
fi
# The override lets tests substitute an explicit inert executable; never eval it.
runner="${PUBLISHING_SECRET_RUNNER:-$repo_root/node_modules/.bin/wrangler}"
# versions secret bulk copies the latest uploaded version into a new one and does not deploy it.
if ! output="$(printf '%s\0%s' "$client_id" "$client_secret" |
  node -e 'let input="";process.stdin.setEncoding("utf8");process.stdin.on("data",c=>input+=c);process.stdin.on("end",()=>{const [id,secret]=input.split("\0");process.stdout.write(JSON.stringify({[process.argv[1]]:id,[process.argv[2]]:secret}));});' "$id_key" "$secret_key" |
  "$runner" versions secret bulk --name divine-crossposter 2>/dev/null)"; then
  unset client_id client_secret
  echo 'Credential installation failed. Check operator access before trying again.' >&2
  exit 1
fi
unset client_id client_secret
# Only the staged version ID is taken from Wrangler's output.
version_id="$(printf '%s\n' "$output" | sed -n 's/.*Created version \([0-9A-Fa-f-]*\).*/\1/p' | head -n 1)"
unset output
echo "Selected credential pair staged in Worker version ${version_id:-unknown}. It is not deployed and provider flags are unchanged; OAuth acceptance still requires verification. See docs/provider-rollout.md to find and deploy the staged version."
