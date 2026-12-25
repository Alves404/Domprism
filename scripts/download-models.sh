#!/usr/bin/env bash
# ==============================================================================
# Domprism v2.2 — Pinned Official Moondream 2 Q4_K Downloader (Linux / macOS)
# Delegates to cross-platform Node.js downloader with Hardware Safety checks.
# ==============================================================================

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
node "$SCRIPT_DIR/download-models.js" "$@"
