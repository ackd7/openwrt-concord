include $(TOPDIR)/rules.mk

PKG_NAME:=concord
PKG_VERSION:=1.0.0
PKG_RELEASE:=1

PKG_LICENSE:=GPL-3.0-or-later
PKG_MAINTAINER:=ackd7

include $(INCLUDE_DIR)/package.mk

define Package/concord
  SECTION:=net
  CATEGORY:=Network
  TITLE:=Transparent Proxy service powered by Concord (Rust) for OpenWrt/ImmortalWrt 25.12+
  URL:=https://github.com/ackd7/openwrt-concord
  PKGARCH:=all
  DEPENDS:=+ca-bundle +curl +firewall4 +ip-full +kmod-inet-diag +kmod-nft-fib +kmod-nft-nat +kmod-nft-socket +kmod-nft-tproxy +kmod-tun +kmod-dummy +libstdcpp +libgcc +ucode +ucode-mod-digest +ucode-mod-fs +ucode-mod-uci +ucode-mod-ubus
endef

define Package/concord/description
  OpenWrt / ImmortalWrt 25.12+ transparent proxy service for the Concord Rust proxy core.
  Features zero-yq pure ucode configuration mixin, nftables (fw4) Redirect/TProxy/TUN dual-stack
  hijacking, Tailscale coexistence, and tmpfs RAM-mode binary management for small-flash routers
  such as MediaTek Filogic MT7981.
endef

define Package/concord/conffiles
/etc/config/concord
/etc/concord/mixin.yaml
endef

define Package/concord/install
	$(INSTALL_DIR) $(1)/etc/concord
	$(INSTALL_DIR) $(1)/etc/concord/ucode
	$(INSTALL_DIR) $(1)/etc/concord/scripts
	$(INSTALL_DIR) $(1)/etc/concord/nftables
	$(INSTALL_DIR) $(1)/etc/concord/profiles
	$(INSTALL_DIR) $(1)/etc/concord/subscriptions
	$(INSTALL_DIR) $(1)/etc/concord/geodata
	$(INSTALL_DIR) $(1)/etc/concord/run

	$(INSTALL_DATA) $(CURDIR)/files/mixin.yaml $(1)/etc/concord/mixin.yaml
	$(INSTALL_DATA) $(CURDIR)/files/nftables/china_ip.nft $(1)/etc/concord/nftables/china_ip.nft
	$(INSTALL_DATA) $(CURDIR)/files/nftables/china_ip6.nft $(1)/etc/concord/nftables/china_ip6.nft

	$(INSTALL_BIN) $(CURDIR)/files/ucode/include.uc $(1)/etc/concord/ucode/include.uc
	$(INSTALL_BIN) $(CURDIR)/files/ucode/tsubasa_render.uc $(1)/etc/concord/ucode/tsubasa_render.uc
	$(INSTALL_BIN) $(CURDIR)/files/ucode/pool.uc $(1)/etc/concord/ucode/pool.uc
	$(INSTALL_BIN) $(CURDIR)/files/ucode/mixin.uc $(1)/etc/concord/ucode/mixin.uc
	$(INSTALL_BIN) $(CURDIR)/files/ucode/hijack.ut $(1)/etc/concord/ucode/hijack.ut

	$(INSTALL_BIN) $(CURDIR)/files/scripts/include.sh $(1)/etc/concord/scripts/include.sh
	$(INSTALL_BIN) $(CURDIR)/files/scripts/core_manager.sh $(1)/etc/concord/scripts/core_manager.sh
	$(INSTALL_BIN) $(CURDIR)/files/scripts/tsubasa_manager.sh $(1)/etc/concord/scripts/tsubasa_manager.sh
	$(INSTALL_BIN) $(CURDIR)/files/scripts/firewall_include.sh $(1)/etc/concord/scripts/firewall_include.sh
	$(INSTALL_BIN) $(CURDIR)/files/scripts/update_geodata.sh $(1)/etc/concord/scripts/update_geodata.sh
	$(INSTALL_BIN) $(CURDIR)/files/scripts/debug.sh $(1)/etc/concord/scripts/debug.sh

	$(INSTALL_DIR) $(1)/etc/config
	$(INSTALL_CONF) $(CURDIR)/files/concord.conf $(1)/etc/config/concord

	$(INSTALL_DIR) $(1)/etc/init.d
	$(INSTALL_BIN) $(CURDIR)/files/concord.init $(1)/etc/init.d/concord

	$(INSTALL_DIR) $(1)/etc/uci-defaults
	$(INSTALL_BIN) $(CURDIR)/files/uci-defaults/99_firewall_concord $(1)/etc/uci-defaults/99_firewall_concord
	$(INSTALL_BIN) $(CURDIR)/files/uci-defaults/99_init_concord $(1)/etc/uci-defaults/99_init_concord

	$(INSTALL_DIR) $(1)/etc/hotplug.d/net
	$(INSTALL_BIN) $(CURDIR)/files/concord.hotplug.net $(1)/etc/hotplug.d/net/99-concord

	$(INSTALL_DIR) $(1)/lib/upgrade/keep.d
	$(INSTALL_DATA) $(CURDIR)/files/concord.upgrade $(1)/lib/upgrade/keep.d/concord
endef

define Package/concord/postrm
#!/bin/sh
if [ -z "$${IPKG_INSTROOT}" ]; then
	uci -q batch <<-EOF >/dev/null
		del firewall.concord
		commit firewall
	EOF
	if [ -f /etc/crontabs/root ] && grep -q "#concord-cron" /etc/crontabs/root; then
		sed -i '/#concord-cron/d' /etc/crontabs/root 2>/dev/null || true
		/etc/init.d/cron reload 2>/dev/null || true
	fi
	nft delete table inet concord 2>/dev/null || true
fi
endef

define Build/Compile
endef

$(eval $(call BuildPackage,concord))
