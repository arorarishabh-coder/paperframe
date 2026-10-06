#!/bin/bash
# Paperframe SD-card repair: runs ONCE at boot (as root, before networking) via cmdline.txt
#   systemd.run=/boot/firmware/paperframe-repair/repair.sh systemd.run_success_action=reboot systemd.unit=kernel-command-line.target
# It (1) restores cmdline.txt first, so the next boot is normal whatever happens, (2) writes a
# Wi-Fi/power diagnostic report onto the card (no passwords), (3) installs the frame software
# shipped in this folder without internet, (4) adds a Wi-Fi network only if wifi.txt was filled
# in, and deletes that file. Then the Pi reboots normally.
set +e
KIT=/boot/firmware/paperframe-repair
CMDLINE=/boot/firmware/cmdline.txt
REPORT="$KIT/diag.txt"

# 1. Never boot into this again.
sed -i 's| systemd.run=[^ ]*||; s| systemd.run_success_action=[^ ]*||; s| systemd.unit=kernel-command-line.target||' "$CMDLINE"

exec >"$REPORT" 2>&1
echo "== Paperframe repair report $(date -u '+%Y-%m-%d %H:%M UTC (Pi clock: may be wrong)')"
echo "== board";        cat /proc/device-tree/model 2>/dev/null; echo; grep PRETTY /etc/os-release
echo "== uptime";       uptime
echo "== power (0x0 = fine; bit 0 now / bit 16 since boot = undervoltage)"; vcgencmd get_throttled 2>/dev/null
echo "== Wi-Fi country";   raspi-config nonint get_wifi_country 2>/dev/null; iw reg get 2>/dev/null | head -3
echo "== rfkill (soft blocked = Wi-Fi switched off)"; rfkill list 2>/dev/null
echo "== NetworkManager enabled?"; systemctl is-enabled NetworkManager 2>/dev/null
echo "== saved Wi-Fi networks (passwords not shown)"
for f in /etc/NetworkManager/system-connections/*; do
  [ -f "$f" ] || continue
  echo "-- $(basename "$f")"
  grep -E '^(id|ssid|autoconnect|key-mgmt|powersave|interface-name)=' "$f"
done
echo "== previous boots"; journalctl --list-boots --no-pager 2>/dev/null | tail -5
echo "== NetworkManager, last boot (tail)"; journalctl -b -1 -u NetworkManager --no-pager 2>/dev/null | grep -viE 'psk|password' | tail -80
echo "== Wi-Fi driver messages, last boot"; journalctl -b -1 -k --no-pager 2>/dev/null | grep -iE 'brcm|wlan|under-voltage|voltage' | tail -40
echo "== paperframe agent, last boot (tail)"; journalctl -b -1 -u paperframe --no-pager 2>/dev/null | tail -25
echo "== errors, last boot"; journalctl -b -1 -p err --no-pager 2>/dev/null | grep -viE 'psk|password' | tail -40
echo "== disk"; df -h / /boot/firmware 2>/dev/null

# Previous boots (journald keeps them since 2026-10-04): what happened before this repair boot.
echo; echo "######## PREVIOUS BOOTS ########"
echo "== boots"; journalctl --list-boots --no-pager 2>/dev/null | tail -6
echo "== Wi-Fi power-save setting files"; cat /etc/NetworkManager/conf.d/*.conf 2>/dev/null
for b in -1 -2 -3; do
  journalctl -b $b -n 1 --no-pager >/dev/null 2>&1 || continue
  echo; echo "======== boot $b: $(journalctl -b $b --no-pager -o short-iso 2>/dev/null | head -1 | cut -c1-25) → $(journalctl -b $b --no-pager -o short-iso 2>/dev/null | tail -1 | cut -c1-25)"
  echo "-- how it ended (last 25 lines of everything)"; journalctl -b $b --no-pager -o short-iso 2>/dev/null | grep -viE 'psk=|password' | tail -25
  echo "-- Wi-Fi (NetworkManager)"; journalctl -b $b -u NetworkManager --no-pager -o short-iso 2>/dev/null | grep -iE 'wlan0|wifi|sae|auth|assoc|fail|reason|activation|state change|secrets|dhcp' | grep -viE 'psk=|password' | tail -40
  echo "-- wpa_supplicant"; journalctl -b $b -u wpa_supplicant --no-pager -o short-iso 2>/dev/null | grep -viE 'psk=|password' | tail -25
  echo "-- Wi-Fi keeper (netd)"; journalctl -b $b -u paperframe-netd --no-pager -o short-iso 2>/dev/null | tail -25
  echo "-- frame agent"; journalctl -b $b -u paperframe --no-pager -o short-iso 2>/dev/null | grep -viE 'showing .* \(tick' | tail -15
  echo "-- kernel: Wi-Fi chip, power, memory, crashes"; journalctl -b $b -k --no-pager -o short-iso 2>/dev/null | grep -iE 'brcm|wlan|voltage|throttl|oom|out of memory|panic|watchdog|mmc|error' | tail -30
done
if [ -f "$KIT/logs-only" ]; then
  echo; echo "== logs only: nothing installed or changed; rebooting into the normal system"
  sync; exit 0
fi

# 3. Install the frame software from the card (same steps as install.sh, without apt/internet).
if [ -d "$KIT/paperframe" ]; then
  echo "== installing frame software from the card"
  rm -rf /opt/paperframe/paperframe
  cp -r "$KIT/paperframe" /opt/paperframe/
  find /opt/paperframe/paperframe -name '__pycache__' -prune -exec rm -rf {} +
  chown -R root:root /opt/paperframe
  chmod -R u=rwX,go=rX /opt/paperframe
  cp "$KIT/systemd/paperframe.service" "$KIT/systemd/paperframe-netd.service" /etc/systemd/system/
  install -d /etc/NetworkManager/conf.d /etc/NetworkManager/dnsmasq-shared.d
  printf '[connection]\nwifi.powersave = 2\n' > /etc/NetworkManager/conf.d/paperframe-wifi.conf
  printf 'address=/#/10.42.0.1\n' > /etc/NetworkManager/dnsmasq-shared.d/paperframe-captive.conf
  ACT=false; [ -f "$KIT/actions-on" ] && ACT=true
  printf '# true: restart Wi-Fi, run the setup network, fix the clock, reboot if the Wi-Fi chip vanishes\nactions = %s\n' "$ACT" > /etc/paperframe/netd.toml
  chmod 644 /etc/paperframe/netd.toml
  systemctl enable paperframe.service paperframe-netd.service 2>/dev/null
  systemctl enable systemd-timesyncd 2>/dev/null
  echo "installed; netd actions = $ACT"
  echo "dnsmasq-base present: $(dpkg -s dnsmasq-base >/dev/null 2>&1 && echo yes || echo NO - the setup network needs it)"
fi

# 3b. A network report 3 minutes after every normal boot, while this kit is on the card.
if [ -f "$KIT/net-report.sh" ]; then
  install -m 755 "$KIT/net-report.sh" /usr/local/sbin/paperframe-net-report
  cat > /etc/systemd/system/paperframe-net-report.service <<'EOF'
[Unit]
Description=Paperframe: write a network report onto the SD card (repair kit)
ConditionPathIsDirectory=/boot/firmware/paperframe-repair
[Service]
Type=oneshot
ExecStart=/usr/local/sbin/paperframe-net-report
EOF
  cat > /etc/systemd/system/paperframe-net-report.timer <<'EOF'
[Unit]
Description=Paperframe network report 3 and 40 minutes after boot
[Timer]
OnBootSec=3min
# again at 40 min: by then the setup hotspot has been up for ~10 min (phones' join attempts show)
OnBootSec=40min
[Install]
WantedBy=timers.target
EOF
  systemctl enable paperframe-net-report.timer 2>/dev/null
  echo "== network report scheduled (3 min after each boot)"
fi

# 4. Optional: a Wi-Fi network typed into wifi.txt (two lines: name, then password). Deleted after.
if [ -s "$KIT/wifi.txt" ]; then
  SSID=$(sed -n '1p' "$KIT/wifi.txt" | tr -d '\r')
  PSK=$(sed -n '2p' "$KIT/wifi.txt" | tr -d '\r')
  if [ -n "$SSID" ]; then
    F="/etc/NetworkManager/system-connections/pf-repair.nmconnection"
    {
      echo "[connection]"; echo "id=pf-repair"; echo "type=wifi"; echo "autoconnect=true"
      echo "[wifi]"; echo "mode=infrastructure"; echo "ssid=$SSID"; echo "powersave=2"
      if [ -n "$PSK" ]; then echo "[wifi-security]"; echo "key-mgmt=wpa-psk"; echo "psk=$PSK"; fi
      echo "[ipv4]"; echo "method=auto"; echo "[ipv6]"; echo "method=auto"
    } > "$F"
    chmod 600 "$F"
    echo "== added Wi-Fi network \"$SSID\" from wifi.txt"
  fi
  shred -u "$KIT/wifi.txt" 2>/dev/null || rm -f "$KIT/wifi.txt"
fi
# Wi-Fi stays switched off on Bookworm until a country is set: make sure one is.
if [ -z "$(raspi-config nonint get_wifi_country 2>/dev/null)" ]; then
  raspi-config nonint do_wifi_country US 2>/dev/null && echo "== Wi-Fi country was unset: set to US"
fi
rfkill unblock wifi 2>/dev/null

echo "== done $(date -u '+%H:%M UTC'); rebooting into the normal system"
sync
exit 0
