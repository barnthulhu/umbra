#!/usr/bin/env python3
"""Runs the real shell code against simulated OpenWrt commands."""
import base64, json, os, pathlib, shutil, subprocess, tempfile, time, unittest
ROOT = pathlib.Path(__file__).resolve().parent.parent
F = ROOT / "package/umbra/files"
K = base64.b64encode(b"k" * 32).decode()
WG = f"[Interface]\nPrivateKey = {K}\nAddress = 10.2.0.2/32, fd00::2/128\nDNS = 10.2.0.1\nPostUp = touch /tmp/pwned\n\n[Peer]\nPublicKey = {K}\nAllowedIPs = 0.0.0.0/0, ::/0\nEndpoint = vpn.example.com:51820\n"
class T(unittest.TestCase):
    def setUp(self):
        self.d = pathlib.Path(tempfile.mkdtemp()); b = self.d / "bin"; b.mkdir()
        self.addCleanup(shutil.rmtree, self.d, True)
        for n in "uci ubus jsonfilter passwd hexdump uclient-fetch wg sleep json-vars wifi ifup ifdown conntrack svc".split():
            shutil.copy(ROOT / "tests/mock/mock.py", b / n); (b / n).chmod(0o755)
        # /etc/init.d/* calls are redirected to a logger
        self.core = self.d / "core.sh"
        self.core.write_text((F / "usr/lib/umbra/core.sh").read_text().replace("/etc/init.d/", "svc "))
        self.plug = self.d / "plugin"
        self.plug.write_text((F / "usr/libexec/rpcd/umbra").read_text().replace("/etc/init.d/", "svc "))
        self.env = dict(os.environ, PATH=f"{b}:{os.environ['PATH']}", MOCK=str(self.d), UM_CORE=str(self.core), UM_JSHN=str(ROOT / "tests/mock/jshn.sh"), UM_RUN=str(self.d / "run"), UM_LEASES=str(self.d / "leases"))
        z = lambda n, net: [n, "zone", {"name": n, "network": net}]
        self.put({"system": [["s", "system", {}]], "uhttpd": [["main", "uhttpd", {}]], "dhcp": [["d", "dnsmasq", {}]],
            "network": [["lan", "interface", {"ipaddr": ["192.168.1.1/24"]}], ["wan", "interface", {}], ["wan6", "interface", {}]],
            "firewall": [z("lan", ["lan"]), z("wan", ["wan", "wan6"]), ["f", "forwarding", {"src": "lan", "dest": "wan"}]],
            "wireless": [["radio0", "wifi-device", {"band": "2g", "disabled": "1"}], ["radio1", "wifi-device", {"band": "5g"}], ["default_radio0", "wifi-iface", {"ssid": "OpenWrt"}]],
            "umbra": [["main", "umbra", {"initialised": "0", "configured": "0", "vpn": "0"}]]})
        self.sh((F / "etc/uci-defaults/99-umbra").read_text().replace("/usr/lib/umbra/core.sh", str(self.core)))
    def put(self, db): (self.d / "uci.json").write_text(json.dumps(db))
    def o(self, cfg, sec): return next((x[2] for x in json.loads((self.d / "uci.json").read_text())[cfg] if x[0] == sec), None)
    def sh(self, code, **e):
        r = subprocess.run(["dash", "-c", code], env={**self.env, **e}, capture_output=True, text=True, timeout=60); self.assertEqual(r.stderr, ""); return r
    def call(self, m, env={}, wait=True, **args):
        before = self.log()
        r = subprocess.run(["dash", self.plug, "call", m], input=json.dumps(args) + "\n", env={**self.env, **env}, capture_output=True, text=True, timeout=60)
        self.assertEqual(r.stderr, "")
        if wait: time.sleep(1.5)
        return {p[1]: p[2] for p in (l.split("\037") for l in r.stdout.splitlines()) if p[0] in "bis"}
    def log(self): p = self.d / "log"; return p.read_text() if p.exists() else ""
    def vpn(self): self.assertEqual(self.call("vpn_import", config=WG, wait=False)["ok"], "1"); self.assertEqual(self.call("vpn_set", enabled=True)["ok"], "1")
    def closed(self):
        self.assertEqual(self.o("firewall", "um_lan_wan")["enabled"], "0")
        self.assertEqual(self.o("firewall", "um_portal")["enabled"], "0")
        self.assertEqual(self.o("firewall", "um_dns_block")["enabled"], "1")
        self.assertEqual(self.o("dhcp", "d")["noresolv"], "1")

    def test_defaults(self):
        db = json.loads((self.d / "uci.json").read_text())["firewall"]
        self.assertEqual([x[0] for x in db if x[1] == "forwarding"], ["um_lan_wan", "um_lan_vpn"])
        self.assertEqual(self.o("firewall", "wan")["network"], ["wan", "wan6", "usbwan", "wwan"])
        self.assertEqual(self.o("network", "lan")["ipaddr"], "192.168.77.1")
    def test_methods_listed(self):
        r = subprocess.run(["dash", self.plug, "list"], env=self.env, capture_output=True, text=True); m = set(json.loads(r.stdout))
        acl = json.loads((F / "usr/share/rpcd/acl.d/umbra.json").read_text())["umbra"]
        self.assertEqual(m, set(acl["read"]["ubus"]["umbra"]) | set(acl["write"]["ubus"]["umbra"]))
    def test_setup(self):
        bad = self.call("setup", password="short", ssid="x", key="12345678", wait=False); self.assertEqual(bad["ok"], "0")
        self.assertEqual(self.call("setup", password="samesame12", ssid="x", key="samesame12", wait=False)["ok"], "0")
        ssid = "Jo's $(reboot) `id` \"w\""
        self.assertEqual(self.call("setup", password="long enough 1", ssid=ssid, key="wifi pass 1")["ok"], "1")
        for r in ("radio0", "radio1"):
            self.assertEqual(self.o("wireless", "um_ap_" + r)["ssid"], ssid); self.assertEqual(self.o("wireless", r)["disabled"], "0")
        self.assertIsNone(self.o("wireless", "default_radio0"))
        self.assertEqual((self.d / "passwd").read_text(), "long enough 1\nlong enough 1\n")
        self.assertEqual(self.call("setup", password="another pass 1", ssid="x", key="12345678", wait=False)["ok"], "0")
    def test_join(self):
        self.assertEqual(self.call("join", {"UP": "wwan"}, radio="radio1", ssid="Hotel", key="", encryption="none", private_mac=True)["ok"], "1")
        self.assertEqual(self.o("wireless", "um_sta")["macaddr"], "02:aa:bb:cc:dd:ee"); self.assertEqual((self.d / "run/join").read_text(), "joined\n")
        for bad in (dict(radio="radio9"), dict(ssid="a\nb"), dict(encryption="wep"), dict(encryption="psk2", key="short")):
            self.assertEqual(self.call("join", wait=False, **{**dict(radio="radio1", ssid="Hotel", key="", encryption="none", private_mac=False), **bad})["ok"], "0")
    def test_join_failure_restores_wifi(self):
        self.call("join", radio="radio1", ssid="Hotel", key="wrongpass", encryption="psk2", private_mac=False); time.sleep(4)
        self.assertEqual((self.d / "run/join").read_text(), "failed\n"); self.assertEqual(self.o("wireless", "um_sta")["disabled"], "1")
    def test_vpn_parse(self):
        self.assertEqual(self.call("vpn_import", config=WG.replace("\n", "\r\n"), wait=False)["ok"], "1")
        n = self.o("network", "um_peer"); self.assertEqual((n["endpoint_host"], n["endpoint_port"], n["allowed_ips"]), ("vpn.example.com", "51820", ["0.0.0.0/0", "::/0"]))
        self.assertNotIn("pwned", (self.d / "uci.json").read_text()); self.assertFalse(os.path.exists("/tmp/pwned"))
        for x, y in ((K, "abc"), ("0.0.0.0/0, ::/0", "10.0.0.0/8"), ("vpn.example.com", "$(id)"), ("51820", "99999"), ("10.2.0.2/32", "* ;id")):
            self.assertEqual(self.call("vpn_import", config=WG.replace(x, y), wait=False)["ok"], "0", y)
        self.assertEqual(self.call("vpn_import", config=WG + WG[WG.index("[Peer]"):], wait=False)["ok"], "0")
    def test_kill_switch(self):
        self.vpn(); self.closed()
        self.assertEqual(self.o("dhcp", "d")["server"], ["10.2.0.1", "/vpn.example.com/9.9.9.9", "/pool.ntp.org/9.9.9.9"])
        l = self.log(); self.assertLess(l.index("svc firewall reload"), l.index("ifup wgvpn")); self.assertIn("conntrack -F", l)
        self.assertEqual(self.call("vpn_remove", wait=False)["ok"], "0")
        self.call("vpn_set", enabled=False); self.assertEqual(self.o("firewall", "um_lan_wan")["enabled"], "1"); self.assertNotIn("server", self.o("dhcp", "d"))
    def test_portal_window(self):
        self.vpn()
        self.assertEqual(self.call("portal_start", ip="8.8.8.8", wait=False)["ok"], "0")
        # keep the window open long enough to inspect it
        (self.d / "bin/sleep").write_text('#!/bin/sh\n[ "$1" = 300 ] && exec /bin/sleep 5\nexit 0\n')
        self.assertEqual(self.call("portal_start", ip="192.168.77.101")["ok"], "1")
        p = self.o("firewall", "um_portal"); self.assertEqual((p["enabled"], p["src_ip"]), ("1", "192.168.77.101"))
        self.assertEqual(self.o("firewall", "um_portal_dns")["src_ip"], "!192.168.77.101"); self.assertEqual(self.o("firewall", "um_lan_wan")["enabled"], "0")
        self.assertEqual(self.call("vpn_set", enabled=False, wait=False)["ok"], "0")
        time.sleep(6); self.closed(); self.assertEqual(self.o("dhcp", "d")["rebind_protection"], "1")
    def test_reboot_closes_portal(self):
        self.vpn(); db = json.loads((self.d / "uci.json").read_text())
        next(x for x in db["umbra"] if x[0] == "main")[2]["portal_ip"] = "192.168.77.101"; self.put(db)
        self.sh(f". {self.core}; um_policy"); self.assertEqual(self.o("firewall", "um_portal")["enabled"], "1")
        init = "\n".join(l for l in (F / "etc/init.d/umbra").read_text().replace("/usr/lib/umbra/core.sh", str(self.core)).splitlines() if "start()" not in l)
        self.sh(init + "\nboot"); self.closed()
    def test_status_and_check(self):
        self.vpn(); s = self.call("status", {"UP": "wwan", "HS": str(int(time.time()) - 20)}, wait=False); self.assertEqual((s["uplink"], s["vpn_up"], s["vpn_on"]), ("wifi", "1", "1"))
        self.assertEqual(self.call("status", {"HS": str(int(time.time()) - 900)}, wait=False)["vpn_up"], "0")
        for net, want in (("success", "online"), ("<html>login", "portal"), ("", "offline")): self.assertEqual(self.call("check", {"NET": net}, wait=False)["state"], want)
unittest.main()
