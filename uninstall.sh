#!/bin/sh
# Uninstaller for openwrt-concord

set -e

echo "Stopping Concord service..."
if [ -x /etc/init.d/concord ]; then
	/etc/init.d/concord stop 2>/dev/null || true
	/etc/init.d/concord disable 2>/dev/null || true
fi

nft delete table inet concord 2>/dev/null || true

if [ -f /etc/crontabs/root ] && grep -q "#concord-cron" /etc/crontabs/root; then
	sed -i '/#concord-cron/d' /etc/crontabs/root 2>/dev/null || true
	/etc/init.d/cron reload 2>/dev/null || true
fi

uci -q batch <<-EOF >/dev/null || true
	del firewall.concord
	commit firewall
EOF

rm -rf \
	/etc/concord/ucode \
	/etc/concord/scripts \
	/etc/init.d/concord \
	/etc/hotplug.d/net/99-concord \
	/lib/upgrade/keep.d/concord \
	/www/luci-static/resources/concord \
	/www/luci-static/resources/view/concord \
	/usr/share/luci/menu.d/luci-app-concord.json \
	/usr/share/rpcd/acl.d/luci-app-concord.json \
	/usr/share/rpcd/ucode/luci.concord \
	/tmp/concord \
	/var/run/concord \
	/tmp/luci-indexcache* \
	/tmp/luci-modulecache/

/etc/init.d/rpcd reload 2>/dev/null || true
echo "Uninstalled openwrt-concord (user profiles under /etc/concord/profiles and /etc/config/concord were preserved)."
