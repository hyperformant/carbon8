#!/usr/bin/env bash
# Makes a key that signs servers.txt, the list a server updates itself from.
# A repo admin runs it once, and again to replace a key.
#
# 1. Makes the `channel` environment, readable only by runs on main.
# 2. Stores a new Ed25519 private key in the first free of its two secrets,
#    CHANNEL_SIGNING_KEY_A and _B. Never on disk, never printed, no copy kept.
# 3. Appends the public half to src/lib/channel-keys.pem. Commit that file.
#
# Replacing a key, and when to delete the old one:
# docs/decisions/2026-12-26-a-server-updates-itself-from-a-signed-list.md
set -euo pipefail

repo=hyperformant/carbon8
cd "$(dirname "$0")/.."

gh api --silent -X PUT "repos/$repo/environments/channel" --input - <<'JSON'
{"deployment_branch_policy": {"protected_branches": false, "custom_branch_policies": true}}
JSON
branches=$(gh api "repos/$repo/environments/channel/deployment-branch-policies" --jq '.branch_policies[].name')
if ! grep -qx main <<<"$branches"; then
  gh api --silent -X POST "repos/$repo/environments/channel/deployment-branch-policies" -f name=main -f type=branch
fi

held=$(gh secret list --env channel --repo "$repo" --json name --jq '.[].name')
slot=
for name in CHANNEL_SIGNING_KEY_A CHANNEL_SIGNING_KEY_B; do
  if ! grep -qx "$name" <<<"$held"; then
    slot=$name
    break
  fi
done
if [ -z "$slot" ]; then
  echo "Both secrets are in use. Delete the old one first: gh secret delete <name> --env channel --repo $repo" >&2
  exit 1
fi

key=$(openssl genpkey -algorithm ed25519)
printf '%s\n' "$key" | gh secret set "$slot" --env channel --repo "$repo"
printf '%s\n' "$key" | openssl pkey -pubout >> src/lib/channel-keys.pem
unset key

echo "Stored the private key as the channel environment's $slot secret."
echo "Added the public key to src/lib/channel-keys.pem. Commit it."
