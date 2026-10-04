"""On-glass experiment: page transitions without the multi-flash, keeping grey text.

Two steps per transition (user request 2026-10-04: "the flickering when a transition happens"):
  1. Flash-free black/white partial refresh to the new page. Every pixel is then known to be pure
     black or white. Grey pixels are rounded (light grey -> white, dark grey -> black) and are always
     driven, even when their rounded value doesn't change, so a previous grey never lingers.
  2. A grey "nudge": the panel's register LUT mode (LUT from registers, panel setting 0x3F), where each
     of the 4 shades gets its own drive pattern. White and black get no drive at all; light-grey pixels
     (now white) get a short pulse toward black, dark-grey pixels (now black) a short pulse toward white.
     There are no shake phases, so nothing flashes.

LUT layout and register sequence follow ZinggJM/GxEPD2_4G (GxEPD2_750_T7, the same UC8179/GD7965
controller): 7 groups x 6 bytes per LUT; byte 0 = four 2-bit phase levels; bytes 1-4 = frames per
phase; byte 5 = repeat. In that library's 4-grey tables, phase "01" drives toward black and "10" toward
white.

Run on the Pi with the agent stopped:
    sudo systemctl stop paperframe
    sudo PYTHONPATH=/opt/paperframe python3 ~/device/tools/gentle_test.py            # defaults
    sudo PYTHONPATH=/opt/paperframe python3 ~/device/tools/gentle_test.py --light 4 --dark 4
    sudo systemctl start paperframe
Options: --light/--dark = nudge length in frames (~20 ms each); --cycles; --invert-old (if step 1 leaves
the old page behind or inverts it); --pages A.png B.png (default: two newest pages in the frame's cache).
"""

from __future__ import annotations

import argparse
import time
from pathlib import Path

import numpy as np
from PIL import Image

CACHE = Path("/var/lib/paperframe/cache")


def levels_of(path: Path) -> np.ndarray:
    a = np.asarray(Image.open(path).convert("L"), dtype=np.int16)
    lv = np.array([0x00, 0x80, 0xC0, 0xFF], dtype=np.int16)
    return lv[np.abs(a[..., None] - lv).argmin(axis=-1)].astype(np.uint8)


def bits(mask: np.ndarray) -> list[int]:
    return np.packbits(mask, axis=1).tobytes()


def lut(*groups: tuple[int, int, int, int, int, int]) -> list[int]:
    out = [b for g in groups for b in g]
    return out + [0] * (42 - len(out))


class Panel:
    def __init__(self):
        from waveshare_epd import epd7in5_V2, epdconfig

        self.cfg = epdconfig
        self.epd = epd7in5_V2.EPD()

    def cmd(self, c: int, *data: int) -> None:
        self.epd.send_command(c)
        for d in data:
            self.epd.send_data(d)

    def burst(self, c: int, data) -> None:
        self.epd.send_command(c)
        self.epd.send_data2(data)

    def refresh(self) -> float:
        t = time.monotonic()
        self.epd.send_command(0x12)
        self.cfg.delay_ms(100)
        self.epd.ReadBusy()
        return time.monotonic() - t

    def full_4gray(self, lv: np.ndarray) -> float:
        """Today's method (vendor 4-grey, multi-flash): the known starting point."""
        self.epd.init_4Gray()
        self.burst(0x10, bits((lv == 0x00) | (lv == 0xC0)))
        self.burst(0x13, bits((lv == 0x00) | (lv == 0x80)))
        return self.refresh()

    def step1_bw(self, old: np.ndarray, new: np.ndarray, invert_old: bool) -> float:
        """Flash-free B/W partial, full screen, with an explicit "old" plane."""
        new_white = new >= 0xC0
        # Grey pixels pretend to have been the opposite of their target, so they are always driven.
        old_white = np.where((old == 0x00) | (old == 0xFF), old == 0xFF, ~new_white)
        if invert_old:
            old_white = ~old_white
        self.epd.init_part()
        self.cmd(0x50, 0xA9, 0x07)
        self.cmd(0x91)
        self.cmd(0x90, 0, 0, 799 // 256, 799 % 256, 0, 0, 479 // 256, 479 % 256, 0x01)
        self.burst(0x10, bits(old_white))  # 1 = white, as the vendor's partial sends its new data
        self.burst(0x13, bits(new_white))
        dt = self.refresh()
        self.cmd(0x92)
        return dt

    def step1_lut(self, old: np.ndarray, new: np.ndarray, invert_old: bool, invert_new: bool) -> float:
        """Flash-free B/W partial with register LUTs: GxEPD2_750_T7's charge-balanced partial waveform.

        Changed pixels get one pre-phase toward their old colour, then one drive to the new colour.
        Unchanged pixels get no drive. No OTP waveform and no temperature trick.
        """
        e = self.epd
        new_black = new < 0xC0
        old_black = np.where((old == 0x00) | (old == 0xFF), old == 0x00, ~new_black)  # greys: always driven
        if invert_old:
            old_black = ~old_black
        nb = ~new_black if invert_new else new_black
        e.reset()
        self.cmd(0x01, 0x07, 0x07, 0x3F, 0x3F)
        self.cmd(0x00, 0x3F)  # LUT from registers
        self.cmd(0x61, 800 // 256, 800 % 256, 480 // 256, 480 % 256)
        self.cmd(0x15, 0x00)
        self.cmd(0x60, 0x22)
        self.cmd(0x82, 0x26)  # VCOM DC -2.0 V, as GxEPD2 _Init_Part
        self.cmd(0x50, 0x39, 0x07)  # N2OCP
        t1, t2, t3, t4 = 30, 5, 30, 5
        self.burst(0x20, lut((0x00, t1, t2, t3, t4, 1)))
        self.burst(0x21, lut((0x00, t1, t2, t3, t4, 1)))  # W->W
        self.burst(0x22, lut((0x5A, t1, t2, t3, t4, 1)))  # K->W
        self.burst(0x23, lut((0x84, t1, t2, t3, t4, 1)))  # W->K
        self.burst(0x24, lut((0x00, t1, t2, t3, t4, 1)))  # K->K
        self.burst(0x25, lut((0x00, t1, t2, t3, t4, 1)))  # border
        self.cmd(0x04)
        self.cfg.delay_ms(100)
        e.ReadBusy()
        self.burst(0x10, bits(old_black))  # 1 = black
        self.burst(0x13, bits(nb))
        return self.refresh()

    def step2_nudge(self, lv: np.ndarray, light: int, dark: int) -> float:
        """Grey nudge: register LUTs, white/black untouched, greys pulsed once."""
        e = self.epd
        e.reset()
        self.cmd(0x01, 0x07, 0x07, 0x3F, 0x3F)  # power setting (as GxEPD2 _InitDisplay)
        self.cmd(0x00, 0x3F)  # LUT from registers
        self.cmd(0x61, 800 // 256, 800 % 256, 480 // 256, 480 % 256)
        self.cmd(0x15, 0x00)
        self.cmd(0x50, 0x31, 0x07)  # as GxEPD2 _Init_4G
        self.cmd(0x60, 0x22)
        n = max(light, dark)
        self.burst(0x20, lut((0x00, n, 0, 0, 0, 1)))  # VCOM: flat
        self.burst(0x21, lut())  # white (planes 0,0): no drive
        self.burst(0x22, lut((0x40, light, 0, 0, 0, 1)))  # light grey (1,0): now white, pulse toward black
        self.burst(0x23, lut((0x80, dark, 0, 0, 0, 1)))  # dark grey (0,1): now black, pulse toward white
        self.burst(0x24, lut())  # black (1,1): no drive
        self.burst(0x25, lut())  # border: no drive
        self.cmd(0x04)  # power on
        self.cfg.delay_ms(100)
        e.ReadBusy()
        self.burst(0x10, bits((lv == 0x00) | (lv == 0xC0)))
        self.burst(0x13, bits((lv == 0x00) | (lv == 0x80)))
        return self.refresh()

    def sleep(self) -> None:
        self.epd.sleep()


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--light", type=int, default=5, help="frames of black pulse for light-grey pixels")
    ap.add_argument("--dark", type=int, default=5, help="frames of white pulse for dark-grey pixels")
    ap.add_argument("--cycles", type=int, default=3)
    ap.add_argument("--hold", type=float, default=8.0, help="seconds to look at each page")
    ap.add_argument("--invert-old", action="store_true")
    ap.add_argument("--invert-new", action="store_true", help="only for --step1 lut")
    ap.add_argument("--step1", choices=["otp", "lut"], default="otp", help="otp = Waveshare's partial (like the clock); lut = GxEPD2 balanced")
    ap.add_argument("--only-step1", action="store_true", help="skip the grey nudge")
    ap.add_argument("--gap", type=float, default=3.0, help="seconds between step 1 and step 2, so you can tell them apart")
    ap.add_argument("--pages", nargs=2, type=Path)
    a = ap.parse_args()

    pages = a.pages or sorted(CACHE.glob("*.png"), key=lambda p: p.stat().st_mtime)[-2:]
    if len(pages) < 2:
        raise SystemExit("need two page PNGs (run the frame once, or pass --pages)")
    lvs = [levels_of(p) for p in pages]
    print("pages:", *[p.name[:12] for p in pages])

    panel = Panel()
    try:
        print(f"start: today's full 4-grey refresh (multi-flash) … {panel.full_4gray(lvs[0]):.1f}s")
        cur = lvs[0]
        for i in range(a.cycles * 2):
            time.sleep(a.hold)
            nxt = lvs[(i + 1) % 2]
            t2 = 0.0
            print(f"transition {i + 1}: STEP 1 (b/w switch) now…", flush=True)
            t1 = panel.step1_lut(cur, nxt, a.invert_old, a.invert_new) if a.step1 == "lut" else panel.step1_bw(cur, nxt, a.invert_old)
            if not a.only_step1:
                time.sleep(a.gap)
                print(f"transition {i + 1}: STEP 2 (grey nudge) now…", flush=True)
                t2 = panel.step2_nudge(nxt, a.light, a.dark)
            print(f"transition {i + 1}: step 1 (b/w) {t1:.1f}s, step 2 (grey nudge) {t2:.1f}s")
            cur = nxt
        time.sleep(a.hold)
    finally:
        panel.sleep()
    print("done. Did transitions flash? Is text grey-smooth after step 2? Any ghost of the other page?")


if __name__ == "__main__":
    main()
