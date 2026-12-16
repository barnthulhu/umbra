# Umbra
Umbra is a privacy focused user friendly OS built for GLiNet routers due inherent security flaws in their software.

A simple travel-router system for the GL.iNet Slate 7 (GL-BE3600). It replaces GL.iNet's firmware with OpenWrt and adds a phone-friendly interface.

**Status: 0.1, untested on hardware.** The router code passes tests against simulated OpenWrt commands. The firmware now builds on GitHub, but no image has been flashed yet. Do not rely on it for safety until the checks below pass on your router.

## What it does

- Setup over a cable: admin password, Wi-Fi name, Wi-Fi password. Wi-Fi stays off until then.
- Joins hotel Wi-Fi, with a private hardware address.
- WireGuard from a `.conf` file. While the VPN is on, devices can only reach the internet through it.
- Hotel sign-in: opens a 5-minute window outside the VPN for your device only. Other devices stay blocked.
- Uses the first uplink that works: cable, then USB, then Wi-Fi.

Not included yet: ad blocking, the side touchscreen, networks that need a username, iPhone USB tethering, more than one saved network, automatic updates.

## What you still have to trust

- Qualcomm's closed Wi-Fi firmware, taken from GL.iNet's 4.9.2 release. No open replacement exists for this chip.
- The router's original bootloader, which is not replaced.
- [fivefold3/openwrt-gl-be3600](https://github.com/fivefold3/openwrt-gl-be3600), an unofficial port tested by its author on one router. The build uses its revision `5159929`.

There are no automatic security updates. You get fixes by moving to a newer revision in `scripts/build.sh`, rebuilding and reflashing.

## Build

**On GitHub:** put this folder in a repository, open Actions, choose "Build Slate 7 firmware", and run it. Expect several hours. Download `umbra-slate7` when it finishes.

**On Linux (Ubuntu 24.04):** install the packages listed in `.github/workflows/build.yml`, then run `scripts/build.sh`.

## Install

Flashing can make the router unusable and may void the warranty.

1. Download the Slate 7's stock firmware from GL.iNet first. It is your way back.
2. Back up the router's flash using `scripts/gl-be3600/backup-mtd.sh` from the port, and follow the notes in that script. The `0:ART` partition holds your unit's radio calibration and exists nowhere else. Keep a copy off the router.
3. Check the image against `SHA256SUMS`.
4. In GL.iNet's admin page, open the local upgrade page, turn "keep settings" off, and upload the file ending in `factory.bin`.
5. Connect a computer to the LAN port and open <https://192.168.77.1>. Your browser warns about the certificate because the router made its own. That is expected on this cable.
6. Finish setup. Do this straight away, because the router has no password until you do.

**If it does not start:** power off, hold reset, and apply power while still holding until recovery starts. Set your computer to 192.168.1.2/24, open <http://192.168.1.1>, and upload the stock firmware or `factory.bin`. This is also how to return to GL.iNet's firmware.

## Use the Mudi 7 for 5G

The Mudi 7 keeps GL.iNet's firmware, because no replacement exists. Treat it like hotel Wi-Fi:

1. Run a cable from the Mudi's Ethernet port (LAN by default) to the Slate's WAN port. Or join the Mudi's Wi-Fi from the Slate.
2. Turn on the VPN on the Slate, not the Mudi.
3. Connect your devices to the Slate only.

The Mudi and the carrier can then see that you use a VPN, when, and how much data, but not which sites. The carrier can still locate the Mudi.

## Check the VPN protection before relying on it

1. With the VPN on, run a DNS leak test and an IP address test. Both should show the VPN provider, for IPv4 and IPv6.
2. Change the VPN file to a wrong server port, turn the VPN on, and confirm no device can load anything.
3. Restart the router while the VPN is on and a device is running `ping 1.1.1.1`. No replies should arrive before the VPN connects.
4. Open the hotel sign-in window on one device and confirm a second device stays offline.
5. Restart during a sign-in window and confirm it is closed afterwards.

With the VPN on, the router itself still looks up two names outside it: the VPN server and `pool.ntp.org` (for the clock). These go to 9.9.9.9. During a sign-in window, the signing-in device's name lookups and the router's own go to the hotel.

## Develop

- `python3 tests/test_backend.py` runs the tests.
- `python3 scripts/build-demo.py preview.html` makes a preview with a simulated router.
- `package/umbra/files/usr/lib/umbra/core.sh` holds all leak protection, in `um_policy`.
