#!/usr/bin/env bash
# #637 (spec #631, #595 item 13): adds LANE_GITHUB_ISSUES_TOKEN, the token Bug reports file with, to both Vercel projects.
#
#   scripts/bug-reports/add-github-token.sh            # the real run: Nikhil generates the token, the script adds it
#   scripts/bug-reports/add-github-token.sh --check    # prints the link and what it would run; reads and sets nothing
#
# 1. It prints (and opens) GitHub's pre-filled fine-grained token page: name, owner, 366 days, Issues: write. On that
#    page choose Repository access → Only select repositories → lane-bug-reports (a link can't pre-select the repo),
#    then Generate token and copy it.
# 2. It reads the token without echoing it, checks that it can see the private repo, and adds it as a Secret to
#    Lane (Production) and Lane Staging (Production and Preview) with `vercel env add … --sensitive --force`, the value
#    on stdin so it never lands in shell history or a process list.
# 3. It prints the date to rotate the token by, for docs/operations/bug-reports.md.
#
# It does not switch Bug reports on (LANE_BUG_REPORTS stays unset until #641) and deploys nothing.
# Sources (fetched 2026-12-15): https://vercel.com/docs/cli/env (`vercel env add <name> --environment production,preview`,
# value on stdin, `--sensitive`, `--force`, `--yes`); https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens
# (pre-filling a fine-grained token: name, description, target_name, expires_in 1–366, permissions such as issues=write).
set -euo pipefail

NAME=LANE_GITHUB_ISSUES_TOKEN
OWNER=Nikhilsharma-lab
REPO="$OWNER/lane-bug-reports"
SCOPE=hinikhilsharma-1847s-projects
# Folders linked to each Vercel project (only .vercel/project.json: IDs, no secret). Outside the repo.
LINKS="${LANE_VERCEL_LINKS:-$HOME/Documents/Work/lane-build-notes/vercel-link}"
TARGETS=("lane:production" "lane-staging:production,preview")
LINK_URL="https://github.com/settings/personal-access-tokens/new?name=Lane+bug+reports&description=Lane+files+Bug+reports+into+$OWNER%2Flane-bug-reports.+Rotate+before+it+expires.&target_name=$OWNER&expires_in=366&issues=write"

check=0
[[ "${1:-}" == "--check" ]] && check=1

say() { printf '  %s\n' "$*"; }
stop() { printf '\n  Stopped: %s\n' "$*" >&2; exit 1; }
vercel_cli() {
  if command -v vercel >/dev/null 2>&1; then vercel "$@" --scope "$SCOPE"
  else pnpm dlx vercel@latest "$@" --scope "$SCOPE"; fi
}

printf '\n  Bug reports: the GitHub token for %s\n\n' "$REPO"
say "1. Generate the token on GitHub's page, pre-filled:"
printf '\n     %s\n\n' "$LINK_URL"
say "   Repository access: Only select repositories → lane-bug-reports. Then Generate token, and copy it."

if (( check )); then
  say ""
  say "--check: nothing is read or set. The real run would:"
  for target in "${TARGETS[@]}"; do
    say "  vercel env add $NAME --environment ${target#*:} --sensitive --force --yes   (project ${target%%:*}, value on stdin)"
  done
  command -v gh >/dev/null 2>&1 && say "  gh: $(gh repo view "$REPO" --json visibility -q .visibility 2>/dev/null || echo 'repo not visible to gh')"
  command -v vercel >/dev/null 2>&1 && say "  vercel CLI: $(vercel --version 2>/dev/null | tail -n1)" || say "  vercel CLI: not installed; the run uses pnpm dlx vercel@latest"
  exit 0
fi

command -v open >/dev/null 2>&1 && open "$LINK_URL" >/dev/null 2>&1 || true
vercel_cli whoami >/dev/null 2>&1 || stop "the Vercel CLI isn't signed in. Run: vercel login"

printf '\n  2. Paste the token (it is not shown) and press Enter: '
read -rs token
printf '\n'
[[ "$token" == github_pat_* ]] || stop "that isn't a fine-grained token (they start github_pat_). Nothing was set."

status=$(curl -s -o /dev/null -w '%{http_code}' -H "Authorization: Bearer $token" -H "Accept: application/vnd.github+json" \
  "https://api.github.com/repos/$REPO")
[[ "$status" == 200 ]] || stop "GitHub answered $status for $REPO with this token. Check its repository access. Nothing was set."
say "GitHub: the token can see $REPO."

for target in "${TARGETS[@]}"; do
  project="${target%%:*}" environments="${target#*:}"
  link="$LINKS/$project"
  if [[ ! -f "$link/.vercel/project.json" ]]; then
    mkdir -p "$link"
    vercel_cli link --yes --project "$project" --cwd "$link" >/dev/null || stop "couldn't link $link to $project."
  fi
  grep -q "\"projectName\":\"$project\"" "$link/.vercel/project.json" || stop "$link isn't linked to $project."
  printf '%s' "$token" | vercel_cli env add "$NAME" --environment "$environments" --sensitive --force --yes \
    --cwd "$link" >/dev/null || stop "Vercel didn't add $NAME to $project ($environments). Rerun the script."
  for environment in ${environments//,/ }; do
    vercel_cli env list --environment "$environment" --cwd "$link" 2>/dev/null | awk '{print $1}' | grep -qx "$NAME" \
      || stop "$NAME isn't listed on $project ($environment) after adding it. Rerun the script."
    say "Vercel: $NAME is on $project ($environment)."
  done
done
unset token

rotate=$(date -v+366d '+%-d %B %Y' 2>/dev/null || date -d '+366 days' '+%-d %B %Y')
printf '\n  3. Done. The token expires about %s. Rotate it before then (docs/operations/bug-reports.md),\n' "$rotate"
say "   and write that date there. Bug reports stay off until LANE_BUG_REPORTS is set (#641)."
printf '\n'
