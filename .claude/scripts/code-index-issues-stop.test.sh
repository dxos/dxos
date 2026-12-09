#!/usr/bin/env bash
#
# Copyright 2026 DXOS.org
#
# Tests for the code-index issue-run Stop hook, by feeding it the JSON the Stop
# event carries inside a throwaway CLAUDE_PROJECT_DIR, so a live run's marker is
# never touched.
#
#   bash .claude/scripts/code-index-issues-stop.test.sh

set -uo pipefail

repo=$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)
sandbox=$(mktemp -d)
trap 'rm -rf "$sandbox"' EXIT

mkdir -p "$sandbox/.claude" "$sandbox/tools/code-index/issues"
export CLAUDE_PROJECT_DIR="$sandbox"
unset CODE_INDEX_ISSUES_MD
hook="$repo/.claude/hooks/code-index-issues-stop.sh"
run="$repo/.claude/scripts/code-index-issues-run.sh"
issues="$sandbox/tools/code-index/issues"

pass=0
fail=0

check() {
  local name=$1 condition=$2
  if eval "$condition"; then
    pass=$((pass + 1))
  else
    fail=$((fail + 1))
    echo "FAIL: $name" >&2
    echo "  output: $out" >&2
  fi
}

stop() {
  out=$(printf '{"session_id":"s","stop_hook_active":false}' | bash "$hook")
}

issue() {
  printf -- '---\nid: %s\nstatus: %s\ncreated: 2026-01-01T00:00:00.000Z\nupdated: %s\n---\n\ntext\n\n## State\n\n```json\n{}\n```\n\n## Metadata\n\n```json\n{}\n```\n' \
    "$1" "$2" "${3:-2026-01-01T00:00:00.000Z}" >"$issues/$1.md"
}

issue C-1 closed
issue C-2 open

stop
check 'inactive run: no output' '[ -z "$out" ]'

bash "$run" start >/dev/null
stop
check 'open issue: block' '[ "$(printf "%s" "$out" | jq -r .decision)" = block ]'
check 'block names the open issue' 'printf "%s" "$out" | jq -r .reason | grep -q "still open: C-2$"'

issue C-2 blocked
issue C-3 closed
stop
check 'all closed or blocked: no block' '[ "$(printf "%s" "$out" | jq -r ".decision // empty")" = "" ]'
check 'all closed or blocked: says so' 'printf "%s" "$out" | jq -r .systemMessage | grep -q "closed or blocked"'
check 'marker kept' '[ -f "$sandbox/.claude/.code-index-issues-run" ]'

issue C-4 open
for attempt in 1 2 3 4 5; do
  stop
  check "unchanged open set: block $attempt" '[ "$(printf "%s" "$out" | jq -r .decision)" = block ]'
done
stop
check 'stall cap: stop passes' '[ "$(printf "%s" "$out" | jq -r ".decision // empty")" = "" ]'
check 'stall cap: says it stalled' 'printf "%s" "$out" | jq -r .systemMessage | grep -q STALLED'

issue C-4 open 2026-01-02T00:00:00.000Z
stop
check 'progress resets the stall count' '[ "$(printf "%s" "$out" | jq -r .decision)" = block ]'

bash "$run" stop >/dev/null
stop
check 'stopped run: no output' '[ -z "$out" ]'

echo "$pass passed, $fail failed"
[ "$fail" -eq 0 ]
