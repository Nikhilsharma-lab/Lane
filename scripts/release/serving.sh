#!/usr/bin/env bash
# What Lane Staging and production serve, from the release tickets: each release is a GitHub issue titled
# "Release main …", and its last comment is the log of what was deployed where. The handoff log can be a release
# behind (#697's retro), so read this before saying what an environment has.
#
#   pnpm serving
set -euo pipefail
repo=Nikhilsharma-lab/Lane

echo "The latest release tickets:"
gh issue list --repo "$repo" --state all --search '"Release main" in:title sort:created-desc' --limit 4 \
  --json number,state,title,closedAt \
  --template '{{range .}}  #{{.number}} {{.state}} {{if .closedAt}}{{slice .closedAt 0 10}}{{else}}open      {{end}} {{.title}}{{"\n"}}{{end}}'

latest="$(gh issue list --repo "$repo" --state all --search '"Release main" in:title sort:created-desc' --limit 1 \
  --json number --jq '.[0].number')"
echo
echo "#$latest's log (its last comment):"
gh issue view "$latest" --repo "$repo" --json comments --jq '.comments[-1].body'
echo
echo "main is at $(git rev-parse --short origin/main) (as last fetched)."
