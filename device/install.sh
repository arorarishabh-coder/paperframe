#!/usr/bin/env bash
# Install the Paperframe agent on Raspberry Pi OS Lite (Bookworm).
#   sudo bash install.sh https://your-paperframe-url
# Safe to re-run: it upgrades the agent in place and keeps /etc/paperframe/agent.toml.
set -euo pipefail

SERVER_URL="${1:-}"
APP_DIR=/opt/paperframe
CONF_DIR=/etc/paperframe
SRC_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# Waveshare driver revision, pinned to the commit verified on real hardware (Pi 3B + 7.5" V2, 2026-10-03).
WAVESHARE_REF="${WAVESHARE_REF:-a794fbc39656b0f93938d1ffb3fdc77eaed9e9fc}"

if [[ $EUID -ne 0 ]]; then
  echo "Run with sudo: sudo bash install.sh https://your-paperframe-url" >&2
  exit 1
fi

echo "==> Installing system packages"
apt-get update -qq
apt-get install -y -qq python3 python3-pil python3-requests python3-gpiozero python3-lgpio python3-spidev python3-numpy python3-websocket git iw dnsmasq-base tzdata-legacy >/dev/null  # dnsmasq-base: NetworkManager's setup hotspot

echo "==> Enabling SPI (the e-ink HAT talks over SPI)"
if command -v raspi-config >/dev/null; then
  raspi-config nonint do_spi 0
fi

echo "==> Creating the paperframe service user"
if ! id paperframe >/dev/null 2>&1; then
  useradd --system --no-create-home --shell /usr/sbin/nologin paperframe
fi
for g in spi gpio; do
  getent group "$g" >/dev/null && usermod -aG "$g" paperframe
done

echo "==> Copying the agent to $APP_DIR"
install -d "$APP_DIR"
rm -rf "$APP_DIR/paperframe"
cp -r "$SRC_DIR/paperframe" "$APP_DIR/"
find "$APP_DIR/paperframe" -name '__pycache__' -prune -exec rm -rf {} +
# The service runs as the unprivileged 'paperframe' user. Files copied from Windows (scp) can
# arrive with folders missing the x bit, so Python sees an empty namespace package
# ("No module named paperframe.__main__"). Normalise: root owns, everyone can read/traverse.
chown -R root:root "$APP_DIR"
chmod -R u=rwX,go=rX "$APP_DIR"

echo "==> Fetching the Waveshare e-Paper driver"
if [[ ! -d "$APP_DIR/waveshare_epd" ]]; then
  tmp="$(mktemp -d)"
  git clone -q --depth 1 --filter=blob:none --sparse https://github.com/waveshareteam/e-Paper.git "$tmp/e-Paper"
  git -C "$tmp/e-Paper" sparse-checkout set RaspberryPi_JetsonNano/python/lib/waveshare_epd
  if [[ "$WAVESHARE_REF" != "master" ]]; then
    git -C "$tmp/e-Paper" fetch -q --depth 1 origin "$WAVESHARE_REF" && git -C "$tmp/e-Paper" checkout -q FETCH_HEAD
  fi
  echo "   waveshare driver at $(git -C "$tmp/e-Paper" rev-parse --short HEAD)"
  cp -r "$tmp/e-Paper/RaspberryPi_JetsonNano/python/lib/waveshare_epd" "$APP_DIR/"
  rm -rf "$tmp"
fi
chmod -R u=rwX,go=rX "$APP_DIR/waveshare_epd"

echo "==> Writing configuration"
install -d "$CONF_DIR"
if [[ ! -f "$CONF_DIR/agent.toml" ]]; then
  cp "$SRC_DIR/agent.example.toml" "$CONF_DIR/agent.toml"
  if [[ -n "$SERVER_URL" ]]; then
    sed -i "s#^server_url = .*#server_url = \"${SERVER_URL%/}\"#" "$CONF_DIR/agent.toml"
  else
    echo "   !! No server URL given. Edit $CONF_DIR/agent.toml and set server_url." >&2
  fi
fi
chmod 644 "$CONF_DIR/agent.toml"
# paperframe-netd starts in observe mode: it reports, but changes nothing until this is switched on
# (frame behaviour changes are approved on the glass first). Re-running the installer keeps the file.
if [[ ! -f "$CONF_DIR/netd.toml" ]]; then
  printf '# true: restart Wi-Fi, run the setup network, fix the clock, reboot if the Wi-Fi chip vanishes
actions = %s
' "${PAPERFRAME_NETD_ACTIONS:-false}" > "$CONF_DIR/netd.toml"
fi
chmod 644 "$CONF_DIR/netd.toml"

echo "==> Turning the board LEDs off at boot"
cat > /etc/systemd/system/paperframe-leds.service <<'EOF'
[Unit]
Description=Paperframe: switch board LEDs off

[Service]
Type=oneshot
ExecStart=/bin/sh -c 'for l in /sys/class/leds/*; do echo none > "$l/trigger" 2>/dev/null; echo 0 > "$l/brightness" 2>/dev/null; done; true'

[Install]
WantedBy=multi-user.target
EOF

echo "==> Wi-Fi reliability: power saving off, setup-page pop-up, network time"
# Pi 3 Wi-Fi power saving is a well-known cause of the frame silently dropping off the network.
install -d /etc/NetworkManager/conf.d /etc/NetworkManager/dnsmasq-shared.d
printf '[connection]
wifi.powersave = 2
' > /etc/NetworkManager/conf.d/paperframe-wifi.conf
# Setup hotspot only (NM "shared" mode): every name resolves to the frame, so phones open the setup page.
printf 'address=/#/10.42.0.1
' > /etc/NetworkManager/dnsmasq-shared.d/paperframe-captive.conf
systemctl reload NetworkManager 2>/dev/null || true
timedatectl set-ntp true 2>/dev/null || true

echo "==> Installing and starting the services"
cp "$SRC_DIR/systemd/paperframe.service" /etc/systemd/system/paperframe.service
cp "$SRC_DIR/systemd/paperframe-netd.service" /etc/systemd/system/paperframe-netd.service
cp "$SRC_DIR/systemd/paperframe-rollback.service" /etc/systemd/system/paperframe-rollback.service
install -m 755 "$SRC_DIR/systemd/paperframe-rollback.sh" /usr/local/sbin/paperframe-rollback
systemctl daemon-reload
systemctl enable --now paperframe-leds.service
systemctl enable paperframe.service paperframe-netd.service
systemctl restart paperframe-netd.service
systemctl restart paperframe.service

echo
echo "Done. The frame will show a 6-digit code: enter it in the Paperframe app: Home → Frame card."
echo "Logs:   journalctl -u paperframe -f"
echo "Config: $CONF_DIR/agent.toml"
echo "Note: if SPI was just enabled for the first time, reboot once (sudo reboot)."
