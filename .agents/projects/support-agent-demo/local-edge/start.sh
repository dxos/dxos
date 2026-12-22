#!/usr/bin/env bash
# Starts the local EDGE + FakeDiscord stack for the Support story's `discord:edge` mode; see README.md.
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
EDGE="${DX_EDGE_CHECKOUT:-$(cd "$HERE/../../../../.." && pwd)/edge}"
RUN="${DX_LOCAL_EDGE_RUN_DIR:-${TMPDIR:-/tmp}/dx-local-edge}"
[ -d "$EDGE/packages/e2e/compute-e2e" ] || { echo "no dxos/edge checkout at $EDGE (set DX_EDGE_CHECKOUT)" >&2; exit 1; }
[ -d "$HOME/.proto/shims" ] && export PATH="$HOME/.proto/shims:$HOME/.proto/bin:$PATH"
mkdir -p "$RUN" "$EDGE/packages/e2e/compute-e2e/test/local"
cp "$HERE/local-discord.edge-test.ts.txt" "$EDGE/packages/e2e/compute-e2e/test/local/local-discord.node.test.ts"
rm -f "$RUN/ready.json"
cd "$EDGE/packages/e2e/compute-e2e"
DX_LOCAL_DISCORD=1 DX_LOCAL_DISCORD_READY_FILE="$RUN/ready.json" DX_TEST_FILE="$RUN/edge-stack.jsonl" \
  nohup pnpm exec vitest run test/local/local-discord.node.test.ts > "$RUN/stack.log" 2>&1 &
echo $! > "$RUN/stack.pid"
echo "started pid $(cat "$RUN/stack.pid"); ready when $RUN/ready.json exists (log: $RUN/stack.log)"
