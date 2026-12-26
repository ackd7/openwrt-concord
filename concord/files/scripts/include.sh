#!/bin/sh

HOME_DIR="/etc/concord"
PROFILES_DIR="$HOME_DIR/profiles"
SUBSCRIPTIONS_DIR="$HOME_DIR/subscriptions"
MIXIN_FILE_PATH="$HOME_DIR/mixin.yaml"
NFTABLES_DIR="$HOME_DIR/nftables"
SCRIPTS_DIR="$HOME_DIR/scripts"
UCODE_DIR="$HOME_DIR/ucode"

RUN_DIR="/var/run/concord"
RUN_HOME_DIR="/tmp/concord/home"
RUN_PROFILE_PATH="$RUN_HOME_DIR/config.yaml"
PID_FILE_PATH="$RUN_DIR/concord.pid"
STARTED_FLAG_PATH="$RUN_DIR/started.flag"
HIJACKED_FLAG_PATH="$RUN_DIR/hijacked.flag"
BRIDGE_NF4_FLAG="$RUN_DIR/bridge_nf4.flag"
BRIDGE_NF6_FLAG="$RUN_DIR/bridge_nf6.flag"

LOG_DIR="/var/log/concord"
APP_LOG_PATH="$LOG_DIR/app.log"
CORE_LOG_PATH="$LOG_DIR/core.log"
DEBUG_LOG_PATH="$LOG_DIR/debug.log"

MIXIN_UC="$UCODE_DIR/mixin.uc"
HIJACK_UT="$UCODE_DIR/hijack.ut"
FIREWALL_INCLUDE_SH="$SCRIPTS_DIR/firewall_include.sh"
CORE_MANAGER_SH="$SCRIPTS_DIR/core_manager.sh"

concord_log() {
	local tag="$1"
	shift
	mkdir -p "$LOG_DIR"
	printf '[%s] [%s] %s\n' "$(date '+%Y-%m-%d %H:%M:%S')" "$tag" "$*" >> "$APP_LOG_PATH"
}

concord_prepare_dirs() {
	mkdir -p "$PROFILES_DIR" "$SUBSCRIPTIONS_DIR" "$NFTABLES_DIR" "$RUN_DIR" "$RUN_HOME_DIR" "$LOG_DIR" /tmp/concord
	[ -f "$APP_LOG_PATH" ] || touch "$APP_LOG_PATH"
	[ -f "$CORE_LOG_PATH" ] || touch "$CORE_LOG_PATH"
	# Keep geodata in persistent or tmpfs run home without breaking symlink safety
	if [ -d "$HOME_DIR/geodata" ]; then
		for f in Country.mmdb geoip.metadb GeoSite.dat ASN.mmdb; do
			if [ -f "$HOME_DIR/geodata/$f" ] && [ ! -f "$RUN_HOME_DIR/$f" ]; then
				cp -f "$HOME_DIR/geodata/$f" "$RUN_HOME_DIR/$f" 2>/dev/null || true
			fi
		done
	fi
}

concord_resolve_binary() {
	local storage path
	storage="$(uci -q get concord.config.core_storage || echo tmpfs)"
	path="$(uci -q get concord.config.core_path || echo /tmp/concord/concord)"
	if [ "$storage" = "persistent" ]; then
		[ -n "$path" ] && echo "$path" || echo "/usr/bin/concord"
	else
		[ -n "$path" ] && echo "$path" || echo "/tmp/concord/concord"
	fi
}

concord_trim_logs() {
	local max_kb
	max_kb="$(uci -q get concord.log.max_size_kb || echo 1024)"
	[ "$max_kb" -gt 0 ] 2>/dev/null || max_kb=1024
	local max_bytes=$((max_kb * 1024))
	for lf in "$APP_LOG_PATH" "$CORE_LOG_PATH"; do
		if [ -f "$lf" ]; then
			local sz
			sz="$(wc -c < "$lf" 2>/dev/null || echo 0)"
			if [ "$sz" -gt "$max_bytes" ]; then
				tail -c "$((max_bytes / 2))" "$lf" > "${lf}.tmp" 2>/dev/null && mv -f "${lf}.tmp" "$lf"
			fi
		fi
	done
}
