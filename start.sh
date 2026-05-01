#!/usr/bin/env bash
# GhostGrid — Start script
set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BACKEND="$SCRIPT_DIR/backend"
FRONTEND="$SCRIPT_DIR/frontend"

echo ""
echo "╔══════════════════════════════════════════╗"
echo "║          GhostGrid Intelligence           ║"
echo "║    RF/SAR/WiFi-CSI Sensing Platform       ║"
echo "╚══════════════════════════════════════════╝"
echo ""

# Install deps if needed
echo "→ Checking backend dependencies..."
(cd "$BACKEND" && [ -d node_modules ] || npm install)

echo "→ Checking frontend dependencies..."
(cd "$FRONTEND" && [ -d node_modules ] || npm install)

echo ""
echo "→ Starting backend on :3001..."
(cd "$BACKEND" && npm start &)
BACKEND_PID=$!

sleep 1

echo "→ Starting frontend on :5173..."
(cd "$FRONTEND" && npm run dev &)
FRONTEND_PID=$!

echo ""
echo "✓ GhostGrid is running:"
echo "  Frontend: http://localhost:5173"
echo "  Backend:  http://localhost:3001"
echo "  WebSocket: ws://localhost:3001/ws"
echo ""
echo "Press Ctrl+C to stop all services."

trap "kill $BACKEND_PID $FRONTEND_PID 2>/dev/null; echo ''; echo 'GhostGrid stopped.'" EXIT INT TERM

wait
