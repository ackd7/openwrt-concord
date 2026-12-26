#!/bin/sh
# Collect sanitized diagnostic snapshot for Concord on OpenWrt/ImmortalWrt

. /etc/concord/scripts/include.sh

echo "===== Concord Diagnostic Snapshot ($(date '+%Y-%m-%d %H:%M:%S')) ====="
echo ""
echo "--- System ---"
uname -a
cat /etc/openwrt_release 2>/dev/null || true
free -m
df -h / /overlay /tmp

echo ""
echo "--- Core Binary ---"
BIN="$(concord_resolve_binary)"
echo "Path: $BIN"
if [ -x "$BIN" ]; then
	"$BIN" --version 2>&1 || true
else
	echo "Binary not executable or missing"
fi

echo ""
echo "--- Service & Process ---"
ps w | grep '[c]oncord' || echo "(no concord process)"
[ -f "$PID_FILE_PATH" ] && echo "PID file: $(cat "$PID_FILE_PATH")"

echo ""
echo "--- UCI Config (sanitized) ---"
uci show concord 2>/dev/null | sed -E "s/(api_secret|url)='[^']*'/\1='***REDACTED***'/g"

echo ""
echo "--- Policy Routing ---"
ip -4 rule show
ip -4 route show table 160 2>/dev/null || true
ip -4 route show table 161 2>/dev/null || true
ip -6 rule show
ip -6 route show table 160 2>/dev/null || true
ip -6 route show table 161 2>/dev/null || true

echo ""
echo "--- nftables (inet concord) ---"
nft list table inet concord 2>&1 || echo "(table inet concord not loaded)"

echo ""
echo "--- Active Proxy Tables Check ---"
nft list tables 2>/dev/null || true

echo ""
echo "--- Profile Validation (concord -t) ---"
if [ -x "$BIN" ] && [ -f "$RUN_PROFILE_PATH" ]; then
	"$BIN" -d "$RUN_HOME_DIR" -t -c "$RUN_PROFILE_PATH" 2>&1 || true
else
	echo "Skipped (binary or runtime config missing)"
fi

echo ""
echo "--- Recent App Log (last 60 lines) ---"
tail -n 60 "$APP_LOG_PATH" 2>/dev/null || true

echo ""
echo "--- Recent Core Log (last 60 lines) ---"
tail -n 60 "$CORE_LOG_PATH" 2>/dev/null || true
