# Paperframe device agent

Runs on a Raspberry Pi with a Waveshare 7.5" V2 e-ink HAT (800×480, black/white). It downloads pages the server has already rendered and shows them. It does no layout, no AI and no outside API calls. The one exception is the clock on Home and Photo, which it redraws in place each minute, because a server image would be stale between syncs.

## What you need
- Raspberry Pi (Zero 2 W, 3, 4 or 5) and a microSD card
- Waveshare 7.5" e-Paper HAT (V2), 800×480 B/W
- Optional: 4 momentary push buttons, each wired from a GPIO pin to GND

| Button | Does | GPIO (BCM) | Header pin |
|---|---|---|---|
| Up | Previous page | 5 | 29 |
| Down | Next page | 6 | 31 |
| Left | Previous photo / stories | 13 | 33 |
| Right | Next photo / stories | 19 | 35 |

Any GND pin works (e.g. 30, 34, 39). These pins avoid the ones the HAT uses (8, 10, 11, 17, 18, 24, 25). To change them, edit `[buttons]` in `/etc/paperframe/agent.toml`.

## Set up
1. **Flash the card** with Raspberry Pi Imager: choose *Raspberry Pi OS Lite (64-bit)*, open the settings (gear icon), and set a hostname, your **Wi-Fi name and password**, and enable SSH.
2. Seat the HAT on the Pi, connect the panel ribbon cable, insert the card and power on.
3. Copy this folder to the Pi and install:
   ```bash
   scp -r device pi@paperframe.local:~/
   ssh pi@paperframe.local
   cd device && sudo bash install.sh https://your-paperframe-url   # bash: scp from Windows drops the +x bit
   sudo reboot   # first install only, so SPI is enabled
   ```
4. The panel shows a **6-digit code**. In the Paperframe app, go to **Device → Claim** and enter it. Within about 10 seconds the frame starts showing your pages.

## How it behaves
- **Pages:** order, timing, quiet hours and pinned photo all come from the app. It checks for changes every `poll_sec` (default 5 min).
- **Buttons:** after a press, auto-advance pauses for 5 minutes (`manual_hold_sec`), so you can read a page without it moving on.
- **Refresh:** pages are drawn in the panel's 4-grey mode, which needs a full (flashing) refresh, so every page change flashes briefly. Clock ticks refresh only the clock's window, without a flash, with one full refresh per hour to clear ghosting. Pages with no grey at all (older 1-bit bitmaps) still use fast partial refreshes, with a full one every 8th change.
- **Quiet hours:** nothing changes on its own. Buttons still work.
- **Offline:** it keeps cycling cached pages and retries with backoff (15s up to 30 min). Pages survive reboots in `/var/lib/paperframe/cache`.
- **Power:** the panel sleeps after every refresh, and the board LEDs are switched off. Unplugging leaves the last page on the glass.

## Operate
```bash
journalctl -u paperframe -f          # live logs
sudo systemctl restart paperframe    # restart
sudo nano /etc/paperframe/agent.toml # change server URL or button pins
sudo rm /var/lib/paperframe/state.json && sudo systemctl restart paperframe   # forget the claim, show a new code
```

## Develop without hardware
```bash
pip install Pillow requests pytest
python tools/mock_server.py --pages ../web/out --dwell 5 --auto-claim 5    # terminal 1
PAPERFRAME_SERVER=http://127.0.0.1:8787 PAPERFRAME_DISPLAY=mock \
PAPERFRAME_STATE_DIR=./.state PAPERFRAME_MOCK_OUT=./frames python -m paperframe   # terminal 2
```
Each refresh is written to `frames/` (`frame.png` is what's on the glass). Tests: `python -m pytest`.
