#!/bin/sh
# Update China Mainland IPv4/IPv6 nftables sets & optional GeoData for Concord

set -e

. /etc/concord/scripts/include.sh

concord_prepare_dirs

MIRROR="$(uci -q get concord.config.core_mirror || echo '')"
wrap_url() {
	if [ -n "$MIRROR" ]; then
		echo "${MIRROR%/}/$1"
	else
		echo "$1"
	fi
}

update_china_ip() {
	local v4_url="https://raw.githubusercontent.com/Loyalsoldier/geoip/release/text/cn.txt"
	local v6_url="https://raw.githubusercontent.com/Loyalsoldier/geoip/release/text/cn6.txt"
	local tmp4="/tmp/concord/cn4.txt"
	local tmp6="/tmp/concord/cn6.txt"

	concord_log "GeoData" "Updating China IPv4 nft set..."
	if curl -fsSL --connect-timeout 15 --max-time 60 -o "$tmp4" "$(wrap_url "$v4_url")"; then
		{
			echo "table inet concord {"
			echo "  set china_ip {"
			echo "    type ipv4_addr"
			echo "    flags interval"
			echo "    auto-merge"
			echo "    elements = {"
			awk 'NF && $0 !~ /^#/ { printf "      %s,\n", $1 }' "$tmp4"
			echo "    }"
			echo "  }"
			echo "}"
		} > "$NFTABLES_DIR/china_ip.nft.new"
		mv -f "$NFTABLES_DIR/china_ip.nft.new" "$NFTABLES_DIR/china_ip.nft"
		rm -f "$tmp4"
		concord_log "GeoData" "China IPv4 nft set updated."
	fi

	concord_log "GeoData" "Updating China IPv6 nft set..."
	if curl -fsSL --connect-timeout 15 --max-time 60 -o "$tmp6" "$(wrap_url "$v6_url")"; then
		{
			echo "table inet concord {"
			echo "  set china_ip6 {"
			echo "    type ipv6_addr"
			echo "    flags interval"
			echo "    auto-merge"
			echo "    elements = {"
			awk 'NF && $0 !~ /^#/ { printf "      %s,\n", $1 }' "$tmp6"
			echo "    }"
			echo "  }"
			echo "}"
		} > "$NFTABLES_DIR/china_ip6.nft.new"
		mv -f "$NFTABLES_DIR/china_ip6.nft.new" "$NFTABLES_DIR/china_ip6.nft"
		rm -f "$tmp6"
		concord_log "GeoData" "China IPv6 nft set updated."
	fi
}

update_geodata() {
	local target_dir="$RUN_HOME_DIR"
	mkdir -p "$target_dir"
	local base="https://github.com/MetaCubeX/meta-rules-dat/releases/latest/download"
	for f in country.mmdb geosite.dat; do
		local dst
		case "$f" in
			country.mmdb) dst="$target_dir/Country.mmdb" ;;
			geosite.dat) dst="$target_dir/GeoSite.dat" ;;
		esac
		concord_log "GeoData" "Downloading $f..."
		curl -fsSL --connect-timeout 15 --max-time 120 -o "${dst}.new" "$(wrap_url "${base}/${f}")" && mv -f "${dst}.new" "$dst" || rm -f "${dst}.new"
	done
	concord_log "GeoData" "GeoData update finished."
}

case "${1:-all}" in
	china_ip) update_china_ip ;;
	geodata) update_geodata ;;
	all)
		update_china_ip
		update_geodata
		;;
	*)
		echo "Usage: $0 {china_ip|geodata|all}" >&2
		exit 1
		;;
esac
