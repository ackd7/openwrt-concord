#!/bin/sh
# Installer for openwrt-concord (ImmortalWrt 25.12+ apk / OpenWrt 24.10+ opkg / direct overlay)
# Usage:
#   sh install.sh [--repo owner/repo] [--branch main] [--mirror https://...]

set -e

REPO="ackd7/openwrt-concord"
BRANCH="main"
MIRROR=""

while [ $# -gt 0 ]; do
	case "$1" in
		--repo) REPO="$2"; shift 2 ;;
		--branch) BRANCH="$2"; shift 2 ;;
		--mirror) MIRROR="${2%/}"; shift 2 ;;
		*) shift ;;
	esac
done

if [ ! -x /sbin/fw4 ]; then
	echo "Error: OpenWrt / ImmortalWrt with firewall4 (nftables) is required." >&2
	exit 1
fi

wrap_url() {
	if [ -n "$MIRROR" ]; then
		echo "${MIRROR}/$1"
	else
		echo "$1"
	fi
}

echo "[1/4] Checking runtime prerequisites..."
MISSING=""
for cmd in curl nft ip ucode utpl; do
	command -v "$cmd" >/dev/null 2>&1 || MISSING="$MISSING $cmd"
done
if command -v ip >/dev/null 2>&1 && ! ip -V 2>&1 | grep -qi iproute2; then
	MISSING="$MISSING ip-full"
fi
[ -f /usr/lib/rpcd/ucode.so ] || MISSING="$MISSING rpcd-mod-ucode"
for mod in fs uci ubus digest; do
	[ -f "/usr/lib/ucode/${mod}.so" ] || MISSING="$MISSING ucode-mod-${mod}"
done
if [ -n "$MISSING" ]; then
	echo "Missing required tools/modules:$MISSING" >&2
	if command -v apk >/dev/null 2>&1; then
		echo "Install with: apk add curl ca-bundle nftables-json ip-full libstdcpp6 libgcc1 rpcd-mod-ucode ucode ucode-mod-digest ucode-mod-fs ucode-mod-uci ucode-mod-ubus kmod-inet-diag kmod-nft-fib kmod-nft-nat kmod-nft-tproxy kmod-nft-socket kmod-tun kmod-dummy" >&2
	else
		echo "Install with: opkg install curl ca-bundle nftables-json ip-full libstdcpp6 libgcc1 rpcd-mod-ucode ucode ucode-mod-digest ucode-mod-fs ucode-mod-uci ucode-mod-ubus kmod-inet-diag kmod-nft-fib kmod-nft-nat kmod-nft-tproxy kmod-nft-socket kmod-tun kmod-dummy" >&2
	fi
	exit 1
fi

TMPDIR="/tmp/openwrt-concord-install"
rm -rf "$TMPDIR"
mkdir -p "$TMPDIR"

TAR_URL="$(wrap_url "https://github.com/${REPO}/archive/refs/heads/${BRANCH}.tar.gz")"
echo "[2/4] Downloading ${TAR_URL}..."
curl -fsSL --retry 2 --connect-timeout 15 --max-time 120 -o "$TMPDIR/src.tar.gz" "$TAR_URL"
tar -xzf "$TMPDIR/src.tar.gz" -C "$TMPDIR"

SRC="$(find "$TMPDIR" -maxdepth 1 -mindepth 1 -type d | head -n 1)"
if [ ! -d "$SRC/concord/files" ] || [ ! -d "$SRC/luci-app-concord" ]; then
	echo "Error: Unexpected archive layout." >&2
	rm -rf "$TMPDIR"
	exit 1
fi

echo "[3/4] Installing backend service and LuCI assets..."
mkdir -p \
	/etc/concord/ucode \
	/etc/concord/scripts \
	/etc/concord/nftables \
	/etc/concord/profiles \
	/etc/concord/subscriptions \
	/etc/concord/run \
	/etc/init.d \
	/etc/hotplug.d/net \
	/lib/upgrade/keep.d \
	/www/luci-static/resources/concord \
	/www/luci-static/resources/view/concord \
	/usr/share/luci/menu.d \
	/usr/share/rpcd/acl.d \
	/usr/share/rpcd/ucode

# Preserve user configuration on upgrade
[ -f /etc/config/concord ] || cp -f "$SRC/concord/files/concord.conf" /etc/config/concord
[ -f /etc/concord/mixin.yaml ] || cp -f "$SRC/concord/files/mixin.yaml" /etc/concord/mixin.yaml
[ -f /etc/concord/nftables/china_ip.nft ] || cp -f "$SRC/concord/files/nftables/china_ip.nft" /etc/concord/nftables/china_ip.nft
[ -f /etc/concord/nftables/china_ip6.nft ] || cp -f "$SRC/concord/files/nftables/china_ip6.nft" /etc/concord/nftables/china_ip6.nft

cp -f "$SRC/concord/files/ucode/"* /etc/concord/ucode/
cp -f "$SRC/concord/files/scripts/"* /etc/concord/scripts/
cp -f "$SRC/concord/files/concord.init" /etc/init.d/concord
cp -f "$SRC/concord/files/concord.hotplug.net" /etc/hotplug.d/net/99-concord
cp -f "$SRC/concord/files/concord.upgrade" /lib/upgrade/keep.d/concord

chmod +x /etc/concord/ucode/*.uc /etc/concord/ucode/*.ut /etc/concord/scripts/*.sh /etc/init.d/concord /etc/hotplug.d/net/99-concord

cp -f "$SRC/luci-app-concord/htdocs/luci-static/resources/concord/"* /www/luci-static/resources/concord/
cp -f "$SRC/luci-app-concord/htdocs/luci-static/resources/view/concord/"* /www/luci-static/resources/view/concord/
cp -f "$SRC/luci-app-concord/root/usr/share/luci/menu.d/luci-app-concord.json" /usr/share/luci/menu.d/
cp -f "$SRC/luci-app-concord/root/usr/share/rpcd/acl.d/luci-app-concord.json" /usr/share/rpcd/acl.d/
cp -f "$SRC/luci-app-concord/root/usr/share/rpcd/ucode/luci.concord" /usr/share/rpcd/ucode/
chmod +x /usr/share/rpcd/ucode/luci.concord

sh "$SRC/concord/files/uci-defaults/99_firewall_concord"
sh "$SRC/concord/files/uci-defaults/99_init_concord"

if [ -n "$MIRROR" ]; then
	uci -q set "concord.config.core_mirror=${MIRROR}"
	uci -q commit concord
fi

echo "[4/4] Refreshing LuCI and rpcd cache..."
rm -rf /tmp/luci-indexcache* /tmp/luci-modulecache/
/etc/init.d/rpcd restart 2>/dev/null || /etc/init.d/rpcd reload 2>/dev/null || true
sync

rm -rf "$TMPDIR"
echo "Done! Open LuCI -> Services -> Concord to download the core binary and select a profile."
