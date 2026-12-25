#!/usr/bin/env bash
# ==============================================================================
# Web-Vision v2.1 — 1-Line Copy-Paste Bootstrapper (Linux & macOS)
#
# 10-Second Quickstart (Multi-IDE Skill + MCP + Lazy Model Auto-Start):
#   curl -fsSL https://raw.githubusercontent.com/Alves404/Web-Vision/master/scripts/install.sh | bash
#
# Full Upfront Download (Engine + 1.7 GB Pinned Moondream 2 Q4_K):
#   WEB_VISION_FULL=1 curl -fsSL https://raw.githubusercontent.com/Alves404/Web-Vision/master/scripts/install.sh | bash
# ==============================================================================

set -euo pipefail

REPO_URL="${WEB_VISION_REPO_URL:-https://github.com/Alves404/Web-Vision.git}"
INSTALL_DIR="${WEB_VISION_DIR:-$HOME/Web-Vision}"

echo "============================================================================"
echo "  WEB-VISION v2.1 — ZERO-WAIT QUICK INSTALLER (LINUX & MACOS)"
echo "============================================================================"

if ! command -v git >/dev/null 2>&1; then
    echo "[ERROR] git is required. Install it first (e.g., 'sudo apt-get install -y git' or 'brew install git')."
    exit 1
fi

if ! command -v node >/dev/null 2>&1; then
    echo "[ERROR] Node.js 18+ is required. Install it from https://nodejs.org or via your package manager."
    exit 1
fi

NODE_MAJOR="$(node -p 'process.versions.node.split(".")[0]')"
if [ "$NODE_MAJOR" -lt 18 ]; then
    echo "[ERROR] Detected Node.js $(node -v). Web-Vision requires Node.js v18 or newer."
    exit 1
fi

if [ -d "$INSTALL_DIR/.git" ]; then
    echo "[*] Existing Web-Vision installation found at $INSTALL_DIR. Pulling latest updates..."
    git -C "$INSTALL_DIR" pull --ff-only || true
else
    echo "[>] Cloning Web-Vision into $INSTALL_DIR..."
    git clone "$REPO_URL" "$INSTALL_DIR"
fi

chmod +x "$INSTALL_DIR/bin/web-vision.js" "$INSTALL_DIR/skills/web-vision/scripts/wv-runner.js" "$INSTALL_DIR"/scripts/*.sh 2>/dev/null || true

cd "$INSTALL_DIR"

if [ "${WEB_VISION_FULL:-0}" = "1" ]; then
    echo "[>] Running full upfront setup (Multi-IDE Skill + MCP + Engine + 1.7 GB Moondream 2 Q4_K)..."
    npm run setup:all
    npm run doctor
elif [ "${WEB_VISION_AUTO:-0}" = "1" ]; then
    echo "[>] Running non-interactive 10-second Quickstart..."
    node "$INSTALL_DIR/bin/web-vision.js" --quickstart --yes
elif [ -r /dev/tty ]; then
    echo "[>] Launching 10-second Web-Vision Quickstart..."
    node "$INSTALL_DIR/bin/web-vision.js" --quickstart < /dev/tty
else
    echo "[>] Non-TTY shell detected. Running automatic 10-second Quickstart..."
    node "$INSTALL_DIR/bin/web-vision.js" --quickstart --yes
fi

echo ""
echo "============================================================================"
echo "  Web-Vision is ready at: $INSTALL_DIR"
echo "  • Watch 5-second live browser demo:  cd \"$INSTALL_DIR\" && npm run demo"
echo "  • Open interactive CLI control panel: cd \"$INSTALL_DIR\" && npm start"
echo "============================================================================"
