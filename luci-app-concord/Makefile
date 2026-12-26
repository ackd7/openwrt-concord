include $(TOPDIR)/rules.mk

LUCI_TITLE:=LuCI support for Concord (Rust Proxy Core)
LUCI_DEPENDS:=+luci-base +rpcd-mod-ucode +concord
LUCI_PKGARCH:=all

PKG_VERSION:=1.0.0
PKG_RELEASE:=1
PKG_LICENSE:=GPL-3.0-or-later
PKG_MAINTAINER:=ackd7

include $(TOPDIR)/feeds/luci/luci.mk

# call BuildPackage - OpenWrt buildroot signature
