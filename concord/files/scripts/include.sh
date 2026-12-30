#!/bin/sh

HOME_DIR="/etc/concord"
PROFILES_DIR="$HOME_DIR/profiles"
SUBSCRIPTIONS_DIR="$HOME_DIR/subscriptions"
MIXIN_FILE_PATH="$HOME_DIR/mixin.yaml"
NFTABLES_DIR="$HOME_DIR/nftables"
GEODATA_DIR="$HOME_DIR/geodata"
GEODATA_MIN_FREE_KB=16384
SCRIPTS_DIR="$HOME_DIR/scripts"
UCODE_DIR="$HOME_DIR/ucode"

RUN_DIR="/var/run/concord"
TSUBASA_RUN_DIR="$RUN_DIR/tsubasa"
RUN_HOME_DIR="/tmp/concord/home"
RUN_PROFILE_PATH="$RUN_DIR/runtime.yaml"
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
TSUBASA_RENDER_UC="$UCODE_DIR/tsubasa_render.uc"
FIREWALL_INCLUDE_SH="$SCRIPTS_DIR/firewall_include.sh"
CORE_MANAGER_SH="$SCRIPTS_DIR/core_manager.sh"
TSUBASA_MANAGER_SH="$SCRIPTS_DIR/tsubasa_manager.sh"

concord_log() {
	local tag="$1"
	shift
	mkdir -p "$LOG_DIR"
	printf '[%s] [%s] %s\n' "$(date '+%Y-%m-%d %H:%M:%S')" "$tag" "$*" >> "$APP_LOG_PATH"
}

concord_geodata_overlay_free_kb() {
	local free_kb
	free_kb="$(df -Pk /overlay 2>/dev/null | awk 'NR == 2 { print $4; exit }')"
	case "$free_kb" in
		''|*[!0-9]*) return 1 ;;
	esac
	printf '%s\n' "$free_kb"
	return 0
}

concord_geodata_can_persist() {
	local free_kb
	free_kb="$(concord_geodata_overlay_free_kb 2>/dev/null)" || return 1
	[ "$free_kb" -ge "$GEODATA_MIN_FREE_KB" ]
}

concord_geodata_persist_file() {
	local src="$1" name="$2" dst tmp
	[ -s "$src" ] || return 1
	if ! concord_geodata_can_persist; then
		concord_log "GeoData" "Not persisting $name: /overlay free space below ${GEODATA_MIN_FREE_KB} KiB."
		return 0
	fi
	mkdir -p "$GEODATA_DIR" || return 1
	dst="$GEODATA_DIR/$name"
	tmp="$dst.new.$$"
	if cp -f "$src" "$tmp" 2>/dev/null && mv -f "$tmp" "$dst"; then
		concord_log "GeoData" "Persisted $name to $GEODATA_DIR ($(wc -c < "$dst" 2>/dev/null || echo 0) bytes)."
		return 0
	fi
	rm -f "$tmp" 2>/dev/null || true
	concord_log "GeoData" "Warning: failed to persist $name to $GEODATA_DIR."
	return 1
}

concord_geodata_sync_to_run() {
	local f src dst
	for f in Country.mmdb geoip.metadb GeoSite.dat ASN.mmdb; do
		src="$GEODATA_DIR/$f"
		dst="$RUN_HOME_DIR/$f"
		if [ -s "$src" ] && [ -s "$dst" ] && cmp -s "$src" "$dst" 2>/dev/null; then
			continue
		fi
		if [ -s "$src" ]; then
			if cp -f "$src" "$dst.new" 2>/dev/null && mv -f "$dst.new" "$dst"; then
				concord_log "GeoData" "Restored $f from $GEODATA_DIR to $RUN_HOME_DIR."
			else
				rm -f "$dst.new" 2>/dev/null || true
				concord_log "GeoData" "Warning: failed to restore $f from $GEODATA_DIR."
			fi
		elif [ -s "$dst" ]; then
			# One-time migration: keep already downloaded GeoData across reboots.
			concord_geodata_persist_file "$dst" "$f" || true
		fi
	done
	return 0
}

concord_prepare_dirs() {
	mkdir -p "$PROFILES_DIR" "$SUBSCRIPTIONS_DIR" "$NFTABLES_DIR" "$RUN_DIR" "$TSUBASA_RUN_DIR" "$RUN_HOME_DIR" "$LOG_DIR" /tmp/concord
	[ -f "$APP_LOG_PATH" ] || touch "$APP_LOG_PATH"
	[ -f "$CORE_LOG_PATH" ] || touch "$CORE_LOG_PATH"
	# Restore /etc/concord/geodata files to RAM run home, or migrate current tmpfs
	# copies to persistent storage when /overlay has >=16 MiB free.
	concord_geodata_sync_to_run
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
