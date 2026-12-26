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
	local v4_url="https://raw.githubusercontent.com/gaoyifan/china-operator-ip/ip-lists/china.txt"
	local v6_url="https://raw.githubusercontent.com/gaoyifan/china-operator-ip/ip-lists/china6.txt"
	local v4_cdn="https://testingcf.jsdelivr.net/gh/gaoyifan/china-operator-ip@ip-lists/china.txt"
	local v6_cdn="https://testingcf.jsdelivr.net/gh/gaoyifan/china-operator-ip@ip-lists/china6.txt"
	local tmp4="/tmp/concord/cn4.txt"
	local tmp6="/tmp/concord/cn6.txt"
	local rc=0

	concord_log "GeoData" "Updating China IPv4 nft set..."
	if curl -fsSL --connect-timeout 10 --max-time 60 -o "$tmp4" "$(wrap_url "$v4_url")" || curl -fsSL --connect-timeout 10 --max-time 60 -o "$tmp4" "$v4_cdn"; then
		local cnt4
		cnt4="$(awk '/^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+(\/[0-9]+)?$/ { n++ } END { print n+0 }' "$tmp4")"
		if [ "$cnt4" -gt 100 ]; then
			{
				echo "table inet concord {"
				echo "  set china_ip {"
				echo "    type ipv4_addr"
				echo "    flags interval"
				echo "    auto-merge"
				echo "    elements = {"
				awk '/^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+(\/[0-9]+)?$/ { printf "      %s,\n", $1 }' "$tmp4"
				echo "    }"
				echo "  }"
				echo "}"
			} > "$NFTABLES_DIR/china_ip.nft.new"
			mv -f "$NFTABLES_DIR/china_ip.nft.new" "$NFTABLES_DIR/china_ip.nft"
			concord_log "GeoData" "China IPv4 nft set updated (${cnt4} entries)."
		else
			concord_log "GeoData" "China IPv4 list invalid (${cnt4} entries); keeping existing set."
			rc=1
		fi
		rm -f "$tmp4"
	else
		concord_log "GeoData" "Failed to download China IPv4 list."
		rc=1
	fi

	concord_log "GeoData" "Updating China IPv6 nft set..."
	if curl -fsSL --connect-timeout 10 --max-time 60 -o "$tmp6" "$(wrap_url "$v6_url")" || curl -fsSL --connect-timeout 10 --max-time 60 -o "$tmp6" "$v6_cdn"; then
		local cnt6
		cnt6="$(awk '/^[0-9a-fA-F:]+(\/[0-9]+)?$/ && /:/ { n++ } END { print n+0 }' "$tmp6")"
		if [ "$cnt6" -gt 50 ]; then
			{
				echo "table inet concord {"
				echo "  set china_ip6 {"
				echo "    type ipv6_addr"
				echo "    flags interval"
				echo "    auto-merge"
				echo "    elements = {"
				awk '/^[0-9a-fA-F:]+(\/[0-9]+)?$/ && /:/ { printf "      %s,\n", $1 }' "$tmp6"
				echo "    }"
				echo "  }"
				echo "}"
			} > "$NFTABLES_DIR/china_ip6.nft.new"
			mv -f "$NFTABLES_DIR/china_ip6.nft.new" "$NFTABLES_DIR/china_ip6.nft"
			concord_log "GeoData" "China IPv6 nft set updated (${cnt6} entries)."
		else
			concord_log "GeoData" "China IPv6 list invalid (${cnt6} entries); keeping existing set."
			rc=1
		fi
		rm -f "$tmp6"
	else
		concord_log "GeoData" "Failed to download China IPv6 list."
		rc=1
	fi

	return "$rc"
}

update_geodata() {
	local target_dir="$RUN_HOME_DIR"
	local rc=0
	mkdir -p "$target_dir"
	local base="https://github.com/MetaCubeX/meta-rules-dat/releases/latest/download"
	local cdn_base="https://testingcf.jsdelivr.net/gh/MetaCubeX/meta-rules-dat@release"
	for f in country.mmdb geosite.dat; do
		local dst
		case "$f" in
			country.mmdb) dst="$target_dir/Country.mmdb" ;;
			geosite.dat) dst="$target_dir/GeoSite.dat" ;;
		esac
		concord_log "GeoData" "Downloading $f..."
		if curl -fsSL --connect-timeout 10 --max-time 90 -o "${dst}.new" "$(wrap_url "${base}/${f}")" && [ -s "${dst}.new" ]; then
			mv -f "${dst}.new" "$dst"
		elif curl -fsSL --connect-timeout 10 --max-time 90 -o "${dst}.new" "${cdn_base}/${f}" && [ -s "${dst}.new" ]; then
			mv -f "${dst}.new" "$dst"
			concord_log "GeoData" "Downloaded $f via jsDelivr fallback."
		else
			rm -f "${dst}.new"
			concord_log "GeoData" "Failed to download $f."
			rc=1
		fi
	done
	# Persist successful downloads to /etc/concord/geodata when /overlay has
	# at least 16 MiB free (concord_geodata_persist_file checks the threshold);
	# otherwise keep RAM-only copies in $RUN_HOME_DIR and continue normally.
	for f in Country.mmdb GeoSite.dat; do
		if [ -s "$target_dir/$f" ]; then
			concord_geodata_persist_file "$target_dir/$f" "$f" || true
		fi
	done
	concord_log "GeoData" "GeoData update finished (rc=${rc})."
	return "$rc"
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
