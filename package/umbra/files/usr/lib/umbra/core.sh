# Shared logic for Umbra. POSIX sh, sourced by the rpcd plugin and init scripts.

UM_LAN='192.168.77'
UM_RUN="${UM_RUN:-/tmp/umbra}"
UM_PORTAL_SECS=300
UM_JOIN_SECS=45

um_is_ip4() {
	echo "$1" | grep -qE '^((25[0-5]|2[0-4][0-9]|1?[0-9]?[0-9])\.){3}(25[0-5]|2[0-4][0-9]|1?[0-9]?[0-9])$'
}

# True if the value contains a newline or other control character.
um_has_ctrl() {
	[ "$(printf '%s' "$1" | tr -d '\000-\037\177' | wc -c)" -ne "$(printf '%s' "$1" | wc -c)" ]
}

um_ssid_ok() {
	local n
	n=$(printf '%s' "$1" | wc -c)
	[ "$n" -ge 1 ] && [ "$n" -le 32 ] && ! um_has_ctrl "$1"
}

um_wifi_key_ok() {
	local n
	n=$(printf '%s' "$1" | wc -c)
	[ "$n" -ge 8 ] && [ "$n" -le 63 ] && ! um_has_ctrl "$1"
}

um_radios() { uci -q show wireless | sed -n "s/^wireless\.\([A-Za-z0-9_]*\)=wifi-device$/\1/p"; }

um_iface_up() { [ "$(ubus call "network.interface.$1" status 2>/dev/null | jsonfilter -q -e '@.up')" = true ]; }

um_rule() { # name enabled key=value...
	local name="$1" on="$2" kv
	shift 2
	uci set "firewall.$name=rule"
	uci set "firewall.$name.name=$name"
	for kv in "$@"; do uci set "firewall.$name.$kv"; done
	uci set "firewall.$name.enabled=$on"
}

# Writes firewall and DNS settings from two facts: is the VPN on, and is a
# sign-in window open for one device. Everything about leak protection is here.
#   VPN off           LAN reaches the internet directly.
#   VPN on            LAN can only leave through the tunnel, whether or not it is up.
#   VPN on + sign-in  One device may use TCP outside the tunnel; the rest stay blocked.
um_policy() {
	local vpn portal open=1 block=0 window=0 dns host boot d
	vpn=$(uci -q get umbra.main.vpn)
	portal=$(uci -q get umbra.main.portal_ip)
	[ "$vpn" = 1 ] && open=0
	if [ "$vpn" = 1 ]; then
		if [ -n "$portal" ]; then window=1; else block=1; fi
	fi

	uci set "firewall.um_lan_wan.enabled=$open"
	uci -q delete dhcp.@dnsmasq[0].server

	boot=9.9.9.9
	if [ "$block" = 1 ]; then
		dns=$(uci -q get umbra.main.vpn_dns)
		host=$(uci -q get network.um_peer.endpoint_host)
		case " $dns " in *" 9.9.9.9 "*) boot=149.112.112.112 ;; esac
		uci set dhcp.@dnsmasq[0].noresolv='1'
		for d in $dns; do uci add_list "dhcp.@dnsmasq[0].server=$d"; done
		# Needed before the tunnel exists: the VPN server's address, and the
		# time (WireGuard fails if the clock is behind).
		um_is_ip4 "$host" || uci add_list "dhcp.@dnsmasq[0].server=/$host/$boot"
		uci add_list "dhcp.@dnsmasq[0].server=/pool.ntp.org/$boot"
	else
		uci set dhcp.@dnsmasq[0].noresolv='0'
	fi
	# Sign-in pages often resolve to private addresses, which this normally blocks.
	if [ -n "$portal" ]; then
		uci set dhcp.@dnsmasq[0].rebind_protection='0'
	else
		uci set dhcp.@dnsmasq[0].rebind_protection='1'
	fi

	# Order matters: the first matching rule wins.
	um_rule um_dns_boot "$block" dest=wan family=ipv4 "dest_ip=$boot" dest_port=53 "proto=tcp udp" target=ACCEPT
	um_rule um_dns_block "$block" dest=wan dest_port=53 "proto=tcp udp" target=REJECT
	um_rule um_portal "$window" src=lan "src_ip=${portal:-$UM_LAN.254}" dest=wan family=ipv4 proto=tcp target=ACCEPT
	um_rule um_portal_dns "$window" src=lan "src_ip=!${portal:-$UM_LAN.254}" family=ipv4 dest_port=53 "proto=tcp udp" target=REJECT
	um_rule um_portal_dns6 "$window" src=lan family=ipv6 dest_port=53 "proto=tcp udp" target=REJECT
	uci commit firewall
	uci commit dhcp
}

# Loads the policy. Existing connections are dropped so none outlive a change.
um_apply() {
	um_policy
	/etc/init.d/firewall reload
	conntrack -F
	/etc/init.d/dnsmasq restart
}

um_portal_close() {
	[ -n "$(uci -q get umbra.main.portal_ip)" ] || return 0
	uci set umbra.main.portal_ip=''
	uci commit umbra
	rm -f "$UM_RUN/portal"
	um_apply
	[ "$(uci -q get umbra.main.vpn)" = 1 ] && ifup wgvpn
	return 0
}

# Parses a WireGuard file into WG_* variables. Nothing in the file is executed;
# PostUp and similar commands are ignored. Sets WG_ERR and returns 1 on failure.
um_wg_parse() {
	local line key val section='' peers=0 item key_re='^[A-Za-z0-9+/]{43}=$'
	WG_ERR='' WG_PRIV='' WG_ADDR='' WG_DNS='' WG_MTU='' WG_PUB='' WG_PSK='' WG_ALLOWED='' WG_HOST='' WG_PORT='' WG_KEEP=25
	while IFS= read -r line || [ -n "$line" ]; do
		line=$(printf '%s' "$line" | tr -d '\r' | sed 's/#.*//; s/^[[:space:]]*//; s/[[:space:]]*$//')
		case "$line" in
			'') continue ;;
			'[Interface]') section=i; continue ;;
			'[Peer]') section=p; peers=$((peers + 1)); continue ;;
		esac
		key=$(printf '%s' "${line%%=*}" | tr -d ' \t' | tr 'A-Z' 'a-z')
		val=$(printf '%s' "${line#*=}" | sed 's/^[[:space:]]*//')
		case "$section:$key" in
			i:privatekey) WG_PRIV=$val ;;
			i:address) WG_ADDR="$WG_ADDR $(echo "$val" | tr ',' ' ')" ;;
			i:dns) for item in $(echo "$val" | tr ',' ' '); do um_is_ip4 "$item" && WG_DNS="$WG_DNS $item"; done ;;
			i:mtu) WG_MTU=$val ;;
			p:publickey) WG_PUB=$val ;;
			p:presharedkey) WG_PSK=$val ;;
			p:allowedips) WG_ALLOWED="$WG_ALLOWED $(echo "$val" | tr ',' ' ')" ;;
			p:endpoint) WG_HOST=${val%:*}; WG_PORT=${val##*:} ;;
			p:persistentkeepalive) WG_KEEP=$val ;;
		esac
	done <<WFEOF
$1
WFEOF
	WG_ADDR=$(echo $WG_ADDR) WG_DNS=$(echo $WG_DNS) WG_ALLOWED=$(echo $WG_ALLOWED)
	[ -n "$WG_DNS" ] || WG_DNS='1.1.1.1'

	if [ "$peers" -ne 1 ]; then WG_ERR='This file needs exactly one [Peer] section.'
	elif ! echo "$WG_PRIV" | grep -qE "$key_re"; then WG_ERR='The private key is missing or damaged.'
	elif ! echo "$WG_PUB" | grep -qE "$key_re"; then WG_ERR='The server public key is missing or damaged.'
	elif [ -n "$WG_PSK" ] && ! echo "$WG_PSK" | grep -qE "$key_re"; then WG_ERR='The preshared key is damaged.'
	elif ! echo "$WG_HOST" | grep -qE '^[A-Za-z0-9]([A-Za-z0-9.-]{0,251}[A-Za-z0-9])?$'; then WG_ERR='The VPN server address is missing or not supported.'
	elif ! echo "$WG_PORT" | grep -qE '^[0-9]{1,5}$' || [ "$WG_PORT" -gt 65535 ]; then WG_ERR='The VPN server port is missing or invalid.'
	elif ! echo "$WG_ADDR $WG_ALLOWED" | grep -qE '^[0-9a-fA-F.:/ ]+$' || [ -z "$WG_ADDR" ]; then WG_ERR='The address lines are missing or invalid.'
	elif ! echo "$WG_KEEP" | grep -qE '^[0-9]{1,5}$'; then WG_ERR='The keepalive value is invalid.'
	elif [ -n "$WG_MTU" ] && ! echo "$WG_MTU" | grep -qE '^1[2-5][0-9]{2}$'; then WG_ERR='The MTU value is invalid.'
	else
		case " $WG_ALLOWED " in
			*' 0.0.0.0/0 '*) return 0 ;;
			*) WG_ERR='This VPN only covers some addresses. Use a full-tunnel file with AllowedIPs = 0.0.0.0/0.' ;;
		esac
	fi
	return 1
}
