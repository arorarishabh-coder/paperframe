"""Build the over-the-air update bundle the server hands to frames.

    python device/tools/make_bundle.py        (or: cd web && npm run device:bundle)

Writes web/public/device/paperframe-<version>.tar.gz (paperframe/ + systemd/, deterministic: sorted,
fixed mtimes, root-owned) and web/src/lib/device/release.json {version, file, sha256, size}.
Run it after changing device code and before deploying the web app; commit both files.
"""

from __future__ import annotations

import gzip
import hashlib
import io
import json
import re
import tarfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
WEB = ROOT.parent / "web"


def version() -> str:
    m = re.search(r'__version__\s*=\s*"([^"]+)"', (ROOT / "paperframe" / "__init__.py").read_text(encoding="utf-8"))
    if not m:
        raise SystemExit("no __version__ in paperframe/__init__.py")
    return m.group(1)


def files() -> list[tuple[str, Path]]:
    out: list[tuple[str, Path]] = []
    for base in ("paperframe", "systemd"):
        for p in sorted((ROOT / base).rglob("*")):
            if p.is_file() and "__pycache__" not in p.parts and p.suffix not in (".pyc",):
                out.append((p.relative_to(ROOT).as_posix(), p))
    return out


def build() -> bytes:
    """The bundle's bytes (deterministic), without writing anything."""
    raw = io.BytesIO()
    with tarfile.open(fileobj=raw, mode="w", format=tarfile.PAX_FORMAT) as tar:
        for name, path in files():
            data = path.read_bytes()
            if path.suffix in (".py", ".service", ".sh", ".toml", ".json", ".txt"):  # LF on the Pi whatever the checkout
                data = data.replace(b"\r\n", b"\n")
            info = tarfile.TarInfo(name)
            info.size, info.mtime, info.mode, info.uid, info.gid, info.uname, info.gname = len(data), 0, 0o644, 0, 0, "root", "root"
            tar.addfile(info, io.BytesIO(data))
    gz = io.BytesIO()
    with gzip.GzipFile(fileobj=gz, mode="wb", mtime=0) as g:
        g.write(raw.getvalue())
    return gz.getvalue()


def main() -> int:
    v = version()
    blob = build()
    out_dir = WEB / "public" / "device"
    out_dir.mkdir(parents=True, exist_ok=True)
    for old in out_dir.glob("paperframe-*.tar.gz"):
        old.unlink()
    name = f"paperframe-{v}.tar.gz"
    (out_dir / name).write_bytes(blob)
    release = {"version": v, "file": f"/device/{name}", "sha256": hashlib.sha256(blob).hexdigest(), "size": len(blob)}
    (WEB / "src" / "lib" / "device" / "release.json").write_text(json.dumps(release, indent=2) + "\n", encoding="utf-8")
    print(f"bundle {name}: {len(blob)} bytes, sha256 {release['sha256'][:16]}…")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
