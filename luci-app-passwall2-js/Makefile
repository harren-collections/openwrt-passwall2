# Copyright (C) 2022-2025 xiaorouji
# Copyright (C) 2026-2027 Openwrt-Passwall Organization
#
# This is free software, licensed under the GNU General Public License v3.

include $(TOPDIR)/rules.mk

PKG_NAME:=luci-app-passwall2-js
PKG_VERSION:=26.12.1
PKG_RELEASE:=1
PKG_PO_VERSION:=$(PKG_VERSION)

LUCI_TITLE:=LuCI support for PassWall2 js version
LUCI_PKGARCH:=all
LUCI_DEPENDS:=+passwall2 +luci-lua-runtime +luci-lib-jsonc

include $(TOPDIR)/feeds/luci/luci.mk

# call BuildPackage - OpenWrt buildroot signature
