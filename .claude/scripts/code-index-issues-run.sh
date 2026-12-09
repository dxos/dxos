#!/usr/bin/env bash
#
# Copyright 2026 DXOS.org
#
# Starts, stops and reports a code-index issue run: while the marker exists, the
# Stop hook (.claude/hooks/code-index-issues-stop.sh) keeps the session working
# until every issue in tools/code-index/issues is closed or blocked.
#
#   bash .claude/scripts/code-index-issues-run.sh start|stop|status

set -euo pipefail

root="${CLAUDE_PROJECT_DIR:-$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)}"
marker="$root/.claude/.code-index-issues-run"
dir="${CODE_INDEX_ISSUES_MD:-$root/tools/code-index/issues}"

case "${1:-status}" in
  start)
    jq -nc --arg started "$(date -u +%Y-%m-%dT%H:%M:%SZ)" '{started: $started, fingerprint: "", blocks: 0}' >"$marker"
    echo "code-index issue run started; the Stop hook holds the session until no issue in $dir is open."
    ;;
  stop)
    rm -f "$marker"
    echo 'code-index issue run stopped.'
    ;;
  status)
    if [ -f "$marker" ]; then
      echo "running: $(cat "$marker")"
    else
      echo 'not running'
    fi
    grep -l '^status: open$' "$dir"/C-*.md 2>/dev/null | xargs -n1 basename 2>/dev/null | sed 's/\.md$//' | paste -sd' ' - \
      | sed 's/^/open: /' || true
    ;;
  *)
    echo "usage: $0 start|stop|status" >&2
    exit 2
    ;;
esac
