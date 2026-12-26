include $(TOPDIR)/rules.mk

PKG_NAME:=concord-core
PKG_VERSION:=0.1.1.3
PKG_RELEASE:=1

CONCORD_TAG:=v0.1.1%2B3

ifeq ($(ARCH),x86_64)
  PKG_SOURCE:=concord-v$(PKG_VERSION)-x86_64-unknown-linux-musl.tar.gz
  PKG_HASH:=1f85177be6808a7234d942f03fffb730a955ac2160d0ca9c3426abd50faae066
else
  # Default to aarch64 metadata when ARCH is unset during `feeds update` (DUMP=1);
  # DEPENDS:=@(aarch64||x86_64) restricts selection/builds to supported targets.
  PKG_SOURCE:=concord-v$(PKG_VERSION)-aarch64-unknown-linux-musl.tar.gz
  PKG_HASH:=b719544edbfd738bdb9582b32f2dc68800036606dc4ff15b57f9fc19280966a7
endif

PKG_SOURCE_URL:=https://github.com/concord-net/concord/releases/download/$(CONCORD_TAG)/
PKG_BUILD_DIR:=$(BUILD_DIR)/$(PKG_NAME)-$(PKG_VERSION)

PKG_LICENSE:=GPL-3.0-or-later
PKG_MAINTAINER:=ackd7

# Prebuilt musl binary is already stripped; avoid re-stripping
RSTRIP:=:

include $(INCLUDE_DIR)/package.mk

define Package/concord-core
  SECTION:=net
  CATEGORY:=Network
  TITLE:=Concord Rust proxy core prebuilt binary (optional, for large flash devices)
  URL:=https://github.com/concord-net/concord
  DEPENDS:=@(aarch64||x86_64) +ca-bundle +libstdcpp +libgcc
endef

define Package/concord-core/description
  Optional prebuilt Concord (Rust) linux-musl binary package installed to /usr/bin/concord.
  Recommended only for routers/x86 devices with >=64MB free flash.
  For small-flash routers (e.g. MT7981 33MB overlay), leave this package unselected and
  let concord use its default tmpfs RAM-mode downloader.
endef

define Build/Prepare
	mkdir -p $(PKG_BUILD_DIR)/unpack $(PKG_BUILD_DIR)/stage
	$(TAR) -xzf $(DL_DIR)/$(PKG_SOURCE) -C $(PKG_BUILD_DIR)/unpack
	find $(PKG_BUILD_DIR)/unpack -maxdepth 2 -type f \( -name 'concord' -o -name 'concord-*' \) ! -name '*.tar.gz' ! -name '*.so*' ! -name 'SHA256SUMS' -exec cp -f {} $(PKG_BUILD_DIR)/stage/concord \;
	test -f $(PKG_BUILD_DIR)/stage/concord
endef

define Build/Compile
endef

define Package/concord-core/install
	$(INSTALL_DIR) $(1)/usr/bin
	$(INSTALL_BIN) $(PKG_BUILD_DIR)/stage/concord $(1)/usr/bin/concord
	if find $(PKG_BUILD_DIR)/unpack -maxdepth 2 -type f -name '*.so*' | grep -q .; then \
		$(INSTALL_DIR) $(1)/usr/lib; \
		find $(PKG_BUILD_DIR)/unpack -maxdepth 2 -type f -name '*.so*' -exec $(INSTALL_DATA) {} $(1)/usr/lib/ \; ; \
	fi
endef

$(eval $(call BuildPackage,concord-core))
