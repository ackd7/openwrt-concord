#!/bin/sh

. "$IPKG_INSTROOT/lib/functions.sh"
. "$IPKG_INSTROOT/etc/concord/scripts/include.sh"

config_load concord
config_get_bool enabled "config" "enabled" 0
config_get_bool core_only "config" "core_only" 0
config_get_bool proxy_enabled "proxy" "enabled" 0
config_get tcp_mode "proxy" "tcp_mode" "redirect"
config_get udp_mode "proxy" "udp_mode" "tproxy"
config_get tun_device "core" "tun_device" "concord0"

if [ "$enabled" = 1 ] && [ "$core_only" = 0 ] && [ "$proxy_enabled" = 1 ]; then
	if [ "$tcp_mode" = "tun" ] || [ "$udp_mode" = "tun" ]; then
		# Remove any previous concord handles first so fw4 reloads stay idempotent
		for chain in input forward; do
			nft -a list chain inet fw4 "$chain" 2>/dev/null | \
				awk '/comment "concord"/ {print $NF}' | \
				while read -r handle; do
					[ -n "$handle" ] && nft delete rule inet fw4 "$chain" handle "$handle" 2>/dev/null || true
				done
		done
		nft insert rule inet fw4 input iifname "$tun_device" counter accept comment "concord" 2>/dev/null || true
		nft insert rule inet fw4 forward oifname "$tun_device" counter accept comment "concord" 2>/dev/null || true
		nft insert rule inet fw4 forward iifname "$tun_device" counter accept comment "concord" 2>/dev/null || true
	fi
fi

exit 0
