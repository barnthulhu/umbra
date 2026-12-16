include $(TOPDIR)/rules.mk

PKG_NAME:=umbra
PKG_VERSION:=0.1.0
PKG_RELEASE:=1
PKG_LICENSE:=GPL-2.0-only

include $(INCLUDE_DIR)/package.mk

define Package/umbra
  SECTION:=admin
  CATEGORY:=Administration
  TITLE:=Simple travel-router interface
  PKGARCH:=all
  DEPENDS:=+rpcd +rpcd-mod-iwinfo +uhttpd +uhttpd-mod-ubus +luci-ssl +jshn +jsonfilter \
	+firewall4 +dnsmasq +kmod-wireguard +wireguard-tools +conntrack
endef

define Package/umbra/description
 Phone-friendly setup, hotel Wi-Fi, and WireGuard with an always-on kill switch.
endef

define Package/umbra/conffiles
/etc/config/umbra
endef

define Build/Compile
endef

define Package/umbra/install
	$(INSTALL_DIR) $(1)/usr/lib/umbra $(1)/usr/libexec/rpcd $(1)/usr/share/rpcd/acl.d
	$(INSTALL_DIR) $(1)/etc/init.d $(1)/etc/uci-defaults $(1)/etc/config
	$(INSTALL_DIR) $(1)/www/umbra $(1)/www/cgi-bin
	$(INSTALL_DATA) ./files/usr/lib/umbra/core.sh $(1)/usr/lib/umbra/
	$(INSTALL_BIN) ./files/usr/libexec/rpcd/umbra $(1)/usr/libexec/rpcd/
	$(INSTALL_DATA) ./files/usr/share/rpcd/acl.d/umbra.json $(1)/usr/share/rpcd/acl.d/
	$(INSTALL_BIN) ./files/etc/init.d/umbra $(1)/etc/init.d/
	$(INSTALL_BIN) ./files/etc/uci-defaults/99-umbra $(1)/etc/uci-defaults/
	$(INSTALL_CONF) ./files/etc/config/umbra $(1)/etc/config/
	$(INSTALL_DATA) ./files/www/umbra.html $(1)/www/
	$(INSTALL_DATA) ./files/www/umbra/app.js ./files/www/umbra/style.css $(1)/www/umbra/
	$(INSTALL_BIN) ./files/www/cgi-bin/umbra-ip $(1)/www/cgi-bin/
endef

$(eval $(call BuildPackage,umbra))
