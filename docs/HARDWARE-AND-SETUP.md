# Paperframe: parts list and setup guide

This covers what to buy, how the cloud side is set up, and how to put the frame together and connect it.

Links go to Amazon searches rather than specific listings, because sellers and stock change. Prices are rough US figures from 2026; check the listing before buying.

---

## 1. Parts list (BOM)

### Must have

| ✔ | Part | What to look for | Approx. | Amazon |
|---|---|---|---|---|
| ☐ | **Raspberry Pi** (pick one) | **Pi 3 Model B / B+**: works as is, and the HAT plugs straight on. **Or Pi Zero 2 WH**: the "H" means the 40-pin header is already soldered. A plain Zero 2 W has no header, so you'd have to solder one. | $35–45 | [Pi 3 B+](https://www.amazon.com/s?k=raspberry+pi+3+model+b%2B) · [Pi Zero 2 WH](https://www.amazon.com/s?k=raspberry+pi+zero+2+wh) |
| ☐ | **Waveshare 7.5" e-Paper HAT (V2)** | Exactly **"7.5inch e-Paper HAT V2, 800×480, black/white"**. It comes as the panel plus a small driver board and ribbon cable. **Avoid** the "(B)" red/black/white and "(HD)" 880×528 versions: they need different settings and refresh much more slowly. | $55–70 | [search](https://www.amazon.com/s?k=waveshare+7.5+inch+e-paper+hat+v2+800x480) |
| ☐ | **microSD card, 16–32 GB** | A1 or A2 rated (SanDisk / Samsung) | $8–10 | [search](https://www.amazon.com/s?k=sandisk+32gb+microsd+a1) |
| ☐ | **Power supply, 5 V 2.5 A micro-USB** | The official Raspberry Pi micro-USB supply is safest. Pi 3 and Zero 2 W both use micro-USB (not USB-C). | $8–12 | [search](https://www.amazon.com/s?k=raspberry+pi+official+micro+usb+power+supply+2.5a) |

### Nice to have

| ✔ | Part | Why | Approx. | Amazon |
|---|---|---|---|---|
| ☐ | **Picture frame, 5×7 in** (or 8×10 with a 5×7 mat) | The panel is about 170 × 111 mm, so it fits a 5×7 opening in landscape. A deep "shadow box" frame leaves room for the Pi behind it. | $12–20 | [search](https://www.amazon.com/s?k=5x7+shadow+box+frame) |
| ☐ | **4 tactile push buttons + female–female jumper wires** | Page and photo buttons (optional; pages change on their own anyway) | $6–8 | [buttons](https://www.amazon.com/s?k=12mm+tactile+push+button+momentary) · [jumpers](https://www.amazon.com/s?k=dupont+jumper+wires+female+to+female) |
| ☐ | **Long or right-angle micro-USB cable** (2–3 m) | Neater cable run down the wall | $8 | [search](https://www.amazon.com/s?k=right+angle+micro+usb+cable+10ft) |
| ☐ | **USB microSD card reader** | Only if your PC has no card slot | $8 | [search](https://www.amazon.com/s?k=usb+microsd+card+reader) |
| ☐ | **Double-sided foam tape / small standoffs** | To hold the Pi and driver board behind the panel | $6 | [search](https://www.amazon.com/s?k=double+sided+foam+mounting+tape) |

**Rough total:** about $105–140 for the must-haves, and $150–200 with a frame and buttons.

**Pi 3 or Zero 2 W?** Both run the same software unchanged. The Pi 3 is fine for testing and on a desk. The Zero 2 W is better for the finished wall frame: it's thinner, fits behind the panel, and idles at about 0.5 W instead of 1.5–2 W.

---

## 2. Cloud setup (the app)

Already done:

- ☑ Supabase project (database, sign-in, photo storage) with all migrations applied
- ☑ Google sign-in
- ☑ Keys in `web/.env.local` (never committed)
- ☑ Vercel project **paperframe**, with the keys copied into Vercel's settings
- ☑ Production deploy at **https://paperframe-ten.vercel.app**

Your steps:

| ✔ | Where | Do this |
|---|---|---|
| ☐ | **Supabase** → Authentication → **URL Configuration** | Set **Site URL** to `https://paperframe-ten.vercel.app`. Under **Redirect URLs**, add `https://paperframe-ten.vercel.app/**` and keep the localhost entry for local testing. |
| ☐ | **Google Cloud Console** → APIs & Services → Credentials → your Paperframe OAuth client | Under **Authorized JavaScript origins**, add `https://paperframe-ten.vercel.app`. The redirect URI stays the Supabase one (`https://<project>.supabase.co/auth/v1/callback`), so nothing changes there. |
| ☐ | **Supabase** → Authentication → **Providers** | Turn **Email** off, so Google is the only way in. |
| ☐ | **Supabase** → Authentication → **Hooks** | Turn on **Before User Created** and choose `public.hook_before_user_created`. This blocks sign-ups from anyone who isn't invited. |
| ☐ | **GitHub** | Create a private repo and push this project (Claude can do it once you say so). Then, under Settings → Secrets and variables → **Actions**, add `PAPERFRAME_URL` = `https://paperframe-ten.vercel.app` and `CRON_SECRET` = the same value as in `.env.local`. That starts the 5-minute update job (`.github/workflows/jobs-tick.yml`). |

**Invite someone:** run `cd web && npm run access -- add their@email.com`. It takes effect on their next sign-in. `npm run access -- list` shows everyone invited, and `npm run access -- remove their@email.com` removes them and disconnects their frames.

---

## 3. Build the frame

1. **Flash the card.** Install [Raspberry Pi Imager](https://www.raspberrypi.com/software/) on your PC and choose:
   - *Device*: your Pi model;
   - *OS*: **Raspberry Pi OS Lite (64-bit)**;
   - *Storage*: the card.

   Before writing, open **Edit settings** and set:
   - hostname `paperframe`;
   - username `pi` and a password;
   - your Wi-Fi name and password (2.4 GHz for a Pi 3B or Zero 2 W);
   - on the Services tab, **enable SSH**.
2. **Connect the panel.** Slide the panel's flat cable into the connector on the Waveshare driver board: lift the black latch, insert the cable with the contacts facing down, then close the latch. On the driver board, set any switches as Waveshare's manual says for the V2 panel (usually **Display Config = B** and **Interface = 0 / 4-line SPI**).
3. **Mount the HAT.** Line the driver board up with the Pi's 40-pin header and press it all the way on. Pin 1 is in the corner nearest the SD card.
4. **Power on.** Insert the card and plug in the power. The first boot takes about 2 minutes.
5. **Install the frame software** from your PC's terminal (PowerShell works). Start from the `eink` folder:
   ```bash
   scp -r device pi@paperframe.local:~/
   ssh pi@paperframe.local
   cd device && sudo bash install.sh https://paperframe-ten.vercel.app
   sudo reboot
   ```
   **Updating later (from the dev PC):** once the deploy key is on the Pi (one-time: append `~/.ssh/paperframe_ed25519.pub` to the Pi's `~/.ssh/authorized_keys`, plus a `paperframe` host alias in `~/.ssh/config`), run `bash device/deploy.sh` from the `eink` folder. It copies `device/` over ssh as a tar stream (keeping permissions) and reruns the installer.
6. **Claim it.** After the reboot, the panel shows a **6-digit code**. In the app's **Home** page, find the **Frame** card, type the code, and press **Connect frame**. Within about 10 seconds the frame starts showing your pages.

### Optional buttons

Wire each button between the listed pin and any ground pin (30, 34 or 39).

| Button | Does | GPIO | Header pin |
|---|---|---|---|
| Up | Previous page | 5 | 29 |
| Down | Next page | 6 | 31 |
| Left | Previous photo / stories | 13 | 33 |
| Right | Next photo / stories | 19 | 35 |

---

## 4. If something's wrong

| Symptom | Try |
|---|---|
| Imager: "Access denied error while writing file to disk" (even as admin) | Windows is holding the card's old partition. In **Terminal (Admin)**: `diskpart` → `list disk` → `select disk N` (the SD card's size, *never* Disk 0) → `clean` → `exit`, then write again. If `clean` fails too, use a USB card reader. |
| `paperframe.local` not found | Wait 2 more minutes after power-on. If it's still missing, find the Pi's IP address in your router's device list and use `pi@<ip>` instead. |
| Panel stays blank after the install | Run `journalctl -u paperframe -n 50` on the Pi. Check the ribbon cable's latch and direction, and check the driver board's switches. |
| Faint ghost images | Normal on e-ink. Every 8th page change does a full (flashing) refresh to clear them. |
| Need a new claim code | `sudo rm /var/lib/paperframe/state.json && sudo systemctl restart paperframe` |
| Frame shows old data | Check the scheduler: from `web/`, run `npm run db:scheduler` (Supabase pg_cron calls `/api/jobs/tick` every 5 min). |

More detail on the device software is in `device/README.md`. Project status is in `docs/STATUS.md`.
