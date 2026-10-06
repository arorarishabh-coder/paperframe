#!/bin/bash
# Paperframe network report: runs 3 minutes after every boot while the repair kit is on the card,
# and writes what the Pi sees onto it (paperframe-repair/net-report.txt). No passwords.
KIT=/boot/firmware/paperframe-repair
[ -d "$KIT" ] || exit 0
exec >"$KIT/net-report.txt" 2>&1
echo "== Paperframe network report, $(uptime -p) after boot; clock says $(date '+%Y-%m-%d %H:%M %Z')"
echo "== time sync"; timedatectl 2>/dev/null | grep -iE 'synchron|NTP|Local time'
echo "== power"; vcgencmd get_throttled 2>/dev/null
echo "== NetworkManager"; nmcli -t general 2>/dev/null; nmcli dev 2>/dev/null
echo "== networks the Pi can see (SECURITY column: the Pi 3B can't join WPA3-only)"
nmcli -f IN-USE,SSID,SECURITY,SIGNAL,CHAN dev wifi list --rescan yes 2>/dev/null
echo "== saved connections"
nmcli -t -f NAME,TYPE,AUTOCONNECT,DEVICE con show 2>/dev/null
nmcli -t -f NAME,TYPE con show 2>/dev/null | while IFS=: read -r name type; do
  [ "$type" = "802-11-wireless" ] || continue
  echo "-- $name: ssid=$(nmcli -g 802-11-wireless.ssid con show "$name" 2>/dev/null) key-mgmt=$(nmcli -g 802-11-wireless-security.key-mgmt con show "$name" 2>/dev/null)"
done
echo "== NetworkManager log (this boot)"
journalctl -b -u NetworkManager --no-pager 2>/dev/null | grep -iE 'wlan0|sae|auth|assoc|fail|reason|activation|state change|secrets' | grep -viE 'psk=|password' | tail -80
echo "== wpa_supplicant log (this boot)"
journalctl -b -u wpa_supplicant --no-pager 2>/dev/null | grep -viE 'psk=|password' | grep -v 'REGDOM-CHANGE\|DSCP-POLICY' | tail -120
echo "== access point (setup hotspot): phones that tried to join"
journalctl -b --no-pager 2>/dev/null | grep -E 'AP-STA|EAPOL|4-Way|WPA: |hostapd|brcmf_.*(ap|key|sae)|IEEE 802.11|dnsmasq-dhcp' | grep -viE 'psk=|password' | tail -60
echo "== Wi-Fi driver (this boot)"; journalctl -b -k --no-pager 2>/dev/null | grep -iE 'brcm|wlan' | tail -30
echo "== addresses"; ip -br addr 2>/dev/null
echo "== paperframe-netd"; systemctl is-active paperframe-netd 2>/dev/null; sed -E 's/"setup_password": "[^"]*"/"setup_password": "(on the glass)"/' /run/paperframe/net.json 2>/dev/null; echo
journalctl -b -u paperframe-netd --no-pager 2>/dev/null | tail -25
echo "== paperframe agent"; systemctl is-active paperframe 2>/dev/null; journalctl -b -u paperframe --no-pager 2>/dev/null | tail -20
sync
