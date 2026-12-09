#!/usr/bin/env bash
#
# Copyright 2026 DXOS.org
#
# Stop hook for a code-index issue run (the code-index-issues skill). While the
# marker `.claude/.code-index-issues-run` exists, the session may not end its
# turn with an issue still `open` in tools/code-index/issues/*.md: each one must
# be fixed and closed, or blocked with a note on the decision it waits on.
#
# It reads the markdown mirror, not the local database, so it works in a cloud
# session that has only the clone.
#
# Bounded on purpose: the marker keeps a fingerprint of the open set (ids plus
# their `updated` times). After $cap consecutive blocks with no change to it the
# stop goes through with a systemMessage, since a session that cannot end is
# worse than a run reported stalled.

set -euo pipefail

root="${CLAUDE_PROJECT_DIR:-$(pwd)}"
marker="$root/.claude/.code-index-issues-run"
dir="${CODE_INDEX_ISSUES_MD:-$root/tools/code-index/issues}"
cap=5

cat >/dev/null
[ -f "$marker" ] || exit 0

# One line per open issue, `C-N <updated>`, read from each file's frontmatter.
open_issues=$(
  for file in "$dir"/C-*.md; do
    [ -f "$file" ] || continue
    awk 'NR == 1 && $0 != "---" { exit } NR > 1 && $0 == "---" { exit }
      /^id: / { id = $2 } /^status: / { status = $2 } /^updated: / { updated = $2 }
      END { if (status == "open") print id, updated }' "$file"
  done | sort -t- -k2 -n
)

state=$(cat "$marker" 2>/dev/null || printf '{}')
previous=$(printf '%s' "$state" | jq -r '.fingerprint // ""' 2>/dev/null || printf '')
blocks=$(printf '%s' "$state" | jq -r '.blocks // 0' 2>/dev/null || printf '0')
case "$blocks" in ('' | *[!0-9]*) blocks=0 ;; esac

save() {
  printf '%s' "$state" | jq -c --arg fingerprint "$1" --argjson blocks "$2" \
    '(if type == "object" then . else {} end) + {fingerprint: $fingerprint, blocks: $blocks}' >"$marker.tmp" 2>/dev/null \
    || jq -nc --arg fingerprint "$1" --argjson blocks "$2" '{fingerprint: $fingerprint, blocks: $blocks}' >"$marker.tmp"
  mv "$marker.tmp" "$marker"
}

if [ -z "$open_issues" ]; then
  save '' 0
  jq -nc '{systemMessage: "code-index issue run: every issue is closed or blocked. End the run with `bash .claude/scripts/code-index-issues-run.sh stop`."}'
  exit 0
fi

if [ "$open_issues" = "$previous" ]; then
  blocks=$((blocks + 1))
else
  blocks=1
fi
save "$open_issues" "$blocks"

ids=$(printf '%s\n' "$open_issues" | cut -d' ' -f1 | paste -sd' ' -)

if [ "$blocks" -gt "$cap" ]; then
  jq -nc --arg ids "$ids" --arg cap "$cap" \
    '{systemMessage: ("code-index issue run STALLED: \($cap) stops in a row left \($ids) open and unchanged. The run is still on; reply to resume it, or end it with `bash .claude/scripts/code-index-issues-run.sh stop`.")}'
  exit 0
fi

reason=$(printf 'A code-index issue run is ON and these issues are still open: %s\n\nYou may not stop while any issue is open. Take the next one:\n1. Read it: `bun tools/code-index/bin/code-index.ts issue show C-N`.\n2. Reproduce, fix, and verify the fix with a test, a typecheck, or the running UI.\n3. `issue close C-N --note "<what changed>"`, then commit the fix with the issue file, one issue per commit: `code-index: <summary> (C-N)`.\n4. If it needs a decision from the user, do not guess: `issue block C-N --note "<the question, and the options>"`.\n\nNever close an issue without a verified fix. Commit and push the issue files as you go. Block %s of %s with no progress allowed before this hook gives up.\n' "$ids" "$blocks" "$cap")
jq -nc --arg reason "$reason" '{decision: "block", reason: $reason}'
