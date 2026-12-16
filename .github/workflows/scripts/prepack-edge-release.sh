#!/bin/bash

# Readies each `edge-release` plugin's EDGE bundle (`dist/plugin`) for its package tarball, ahead of the pkg.pr.new and
# npm publishes: `prepack-edge-release` checks the bundle and drops its source maps. A plugin whose check fails stops
# neither the others nor the publish; its package ships no bundle.

set -euo pipefail

# `check-edge-release` leaves no `dist/plugin` when it fails, so there is no unchecked bundle to remove.
if ! moon exec --on-failure continue '#edge-release:prepack-edge-release'; then
  echo "::warning::Some plugins failed check-edge-release; their packages publish without an EDGE bundle."
fi
