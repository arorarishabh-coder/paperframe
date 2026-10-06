"""Put the Paperframe repair kit on a Pi's SD card (its "bootfs" partition, e.g. E:\\ on Windows).

    python device/tools/make_repair_kit.py E:\\ [--actions-on]

Copies repair.sh + the current frame software into bootfs/paperframe-repair/, adds an empty
wifi.txt the owner may fill in (line 1: network name, line 2: password), and appends the one-shot
boot hook to cmdline.txt (backing it up first). repair.sh removes the hook on its first boot.
"""

from __future__ import annotations

import argparse
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
HOOK = " systemd.run=/boot/firmware/paperframe-repair/repair.sh systemd.run_success_action=reboot systemd.unit=kernel-command-line.target"


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("bootfs", type=Path)
    ap.add_argument("--actions-on", action="store_true", help="install paperframe-netd with actions = true")
    ap.add_argument("--logs-only", action="store_true", help="only copy the diagnostic report + previous boots' logs onto the card; change nothing")
    a = ap.parse_args()
    boot = a.bootfs
    cmdline = boot / "cmdline.txt"
    if not cmdline.exists() or not (boot / "config.txt").exists():
        print(f"{boot} doesn't look like a Raspberry Pi bootfs (no cmdline.txt/config.txt)", file=sys.stderr)
        return 1
    kit = boot / "paperframe-repair"
    if kit.exists():
        shutil.rmtree(kit)
    kit.mkdir()
    shutil.copytree(ROOT / "paperframe", kit / "paperframe", ignore=shutil.ignore_patterns("__pycache__", "*.pyc"))
    shutil.copytree(ROOT / "systemd", kit / "systemd")
    (kit / "repair.sh").write_bytes((ROOT / "tools" / "repair" / "repair.sh").read_bytes().replace(b"\r\n", b"\n"))
    (kit / "net-report.sh").write_bytes((ROOT / "tools" / "repair" / "net-report.sh").read_bytes().replace(b"\r\n", b"\n"))
    (kit / "wifi.txt").write_text("", encoding="utf-8")
    if a.logs_only:
        (kit / "logs-only").write_text("export logs only\n", encoding="utf-8")
    if a.actions_on:
        (kit / "actions-on").write_text("approved by the owner\n", encoding="utf-8")
    line = cmdline.read_text(encoding="utf-8").strip("\r\n")
    if not (boot / "cmdline.txt.paperframe-backup").exists():
        (boot / "cmdline.txt.paperframe-backup").write_text(line + "\n", encoding="utf-8")
    if "paperframe-repair" not in line:
        line += HOOK
    cmdline.write_bytes((line + "\n").encode("utf-8"))  # one line, LF
    print(f"repair kit ready on {boot} ({'logs only' if a.logs_only else 'netd actions ' + ('ON' if a.actions_on else 'off')})")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
