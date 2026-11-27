#!/usr/bin/env bash
# usage: bash scripts/task-report/make-pdf.sh <data.json> [label]   (Windows Git Bash, uses Edge headless)
set -e
DIR="$(cd "$(dirname "$0")" && pwd)"; ROOT="$DIR/../.."
IN="$1"; LABEL="${2:-production}"; STAMP=$(date +%Y-%m-%d)
mkdir -p "$ROOT/docs/reports"
HTML="$ROOT/docs/reports/task-status-$STAMP.html"; PDF="$ROOT/docs/reports/task-status-$STAMP.pdf"
node "$DIR/build-report.js" "$IN" "$HTML" "$LABEL"
"/c/Program Files (x86)/Microsoft/Edge/Application/msedge.exe" --headless --disable-gpu --no-pdf-header-footer \
  --print-to-pdf="$(cygpath -w "$PDF")" "file:///$(cygpath -m "$HTML")" 2>/dev/null
echo "$PDF"
