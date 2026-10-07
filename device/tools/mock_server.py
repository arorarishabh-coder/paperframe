"""A stand-in for the Paperframe device API (docs/CONTRACTS.md), serving the renderer's sample PNGs.

Run:  python tools/mock_server.py --pages ../web/out --port 8787
Then: POST /mock/claim (or pass --auto-claim 20) to simulate claiming the frame in the PWA.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import secrets
import threading
import time
from dataclasses import dataclass, field
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any

# Clock geometry comes from the renderer's single source of truth, so mock and server can't drift.
_OVERLAYS = json.loads((Path(__file__).resolve().parents[2] / "web" / "src" / "render" / "overlays.json").read_text(encoding="utf-8"))
HOME_CLOCK = _OVERLAYS["home"][0]
PHOTO_CLOCK = _OVERLAYS["photos"][0]


@dataclass
class MockState:
    pages_dir: Path
    claim_code: str = "482913"
    tokens: set[str] = field(default_factory=set)
    claimed: bool = False
    dwell: int = 60
    photo_interval: int = 780
    quiet: dict[str, str] | None = None
    timezone: str = "America/Chicago"
    poll_sec: int = 300
    pinned: dict[str, str] | None = None
    push_id: str | None = None
    push_page: str | None = None
    wifi_add: list[dict[str, Any]] = field(default_factory=list)  # networks "added in the app"
    commands: list[dict[str, Any]] = field(default_factory=list)  # remote commands from the app
    story: dict[str, Any] | None = None  # story time: {"seq", "page", "items": [image names]}
    story_waits: int = 0
    failing_images: set[str] = field(default_factory=set)  # image names that answer 500 (download failures)
    acks: list[dict[str, Any]] = field(default_factory=list)
    registrations: int = 0
    lock: threading.Lock = field(default_factory=threading.Lock)

    def _item(self, name: str, overlays: list[dict] | None = None) -> dict[str, Any] | None:
        path = self.pages_dir / f"{name}.png"
        if not path.exists():
            return None
        etag = hashlib.sha1(path.read_bytes()).hexdigest()
        return {"id": name, "image_url": f"/images/{name}.png", "etag": etag, "overlays": overlays or []}

    def manifest(self) -> dict[str, Any]:
        if self.story:
            items = [i for i in (self._item(n) for n in self.story["items"]) if i]
            cur = items[self.story["page"]]["id"]
            return {
                "claimed": True,
                "config": {
                    "timezone": self.timezone, "auto_advance": False, "page_dwell_sec": self.dwell, "manual_hold_sec": 3600,
                    "quiet_hours": None, "full_refresh_every": 6, "poll_sec": self.poll_sec, "push_id": self.push_id, "push_page": self.push_page,
                    "pinned": {"page": "story", "item_id": cur},
                    "story": {"seq": self.story["seq"], "page": self.story["page"], "item_id": cur, "wait_url": "/api/device/story/wait"},
                },
                "pages": [{"type": "story", "item_interval_sec": 0, "items": items}],
            }
        spec = [
            ("home", [("home", [HOME_CLOCK])], 0),
            ("weather", [("weather", None)], 0),
            ("photos", [("photos", [PHOTO_CLOCK]), ("photos-landscape", [PHOTO_CLOCK])], self.photo_interval),
            ("portfolio", [("portfolio", None)], 0),
            ("news", [("news", None)], 0),
        ]
        pages = []
        for ptype, items, interval in spec:
            built = [i for i in (self._item(n, o) for n, o in items) if i]
            if built:
                pages.append({"type": ptype, "item_interval_sec": interval, "items": built})
        return {
            "claimed": True,
            "config": {
                "timezone": self.timezone,
                "auto_advance": True,
                "page_dwell_sec": self.dwell,
                "manual_hold_sec": 300,
                "quiet_hours": self.quiet,
                "full_refresh_every": 8,
                "poll_sec": self.poll_sec,
                "pinned": self.pinned,
                "push_id": self.push_id,
                "push_page": self.push_page,
                "wifi_add": self.wifi_add,
                "commands": self.commands,
            },
            "pages": pages,
        }


def make_handler(state: MockState):
    class Handler(BaseHTTPRequestHandler):
        def log_message(self, fmt: str, *args: Any) -> None:  # quiet by default
            pass

        def _json(self, code: int, body: Any, headers: dict[str, str] | None = None) -> None:
            data = json.dumps(body).encode()
            self.send_response(code)
            self.send_header("Content-Type", "application/json")
            for k, v in (headers or {}).items():
                self.send_header(k, v)
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)

        def _authed(self) -> bool:
            auth = self.headers.get("Authorization", "")
            return auth.startswith("Bearer ") and auth[7:] in state.tokens

        def do_POST(self) -> None:
            length = int(self.headers.get("Content-Length") or 0)
            body = json.loads(self.rfile.read(length) or b"{}")
            if self.path == "/api/device/register":
                token = secrets.token_urlsafe(24)
                with state.lock:
                    # Per contract: re-registering invalidates the old token AND unclaims the device.
                    state.tokens = {token}
                    state.claimed = False
                    state.claim_code = f"{secrets.randbelow(10**6):06d}"
                    state.registrations += 1
                self._json(200, {"device_id": "dev-1", "device_token": token, "claim_code": state.claim_code, "claimed": state.claimed})
            elif self.path == "/api/device/ack":
                if not self._authed():
                    return self._json(401, {"error": "bad token"})
                with state.lock:
                    state.acks.append(body)
                self.send_response(204)
                self.end_headers()
            elif self.path == "/mock/claim":
                state.claimed = True
                self._json(200, {"claimed": True})
            elif self.path == "/mock/revoke":
                state.tokens.clear()
                self._json(200, {"revoked": True})
            else:
                self._json(404, {"error": "not found"})

        def do_GET(self) -> None:
            if self.path.startswith("/api/device/story/wait"):
                if not self._authed():
                    return self._json(401, {"error": "bad token"})
                seen = int(self.path.split("seq=")[-1]) if "seq=" in self.path else 0
                with state.lock:
                    state.story_waits += 1
                for _ in range(20):  # the real server holds ~25 s; tests: 2 s
                    st = state.story
                    if not st:
                        return self._json(200, {"active": False})
                    if st["seq"] != seen:
                        return self._json(200, {"active": True, "seq": st["seq"], "page": st["page"], "item_id": st["items"][st["page"]]})
                    time.sleep(0.1)
                st = state.story
                return self._json(200, {"active": True, "seq": st["seq"], "page": st["page"], "item_id": st["items"][st["page"]]} if st else {"active": False})
            if self.path == "/api/device/sync":
                if not self._authed():
                    return self._json(401, {"error": "bad token"})
                body = state.manifest() if state.claimed else {"claimed": False, "claim_code": state.claim_code}
                etag = '"' + hashlib.sha1(json.dumps(body, sort_keys=True).encode()).hexdigest() + '"'
                if self.headers.get("If-None-Match") == etag:
                    self.send_response(304)
                    self.send_header("ETag", etag)
                    self.end_headers()
                    return
                return self._json(200, body, {"ETag": etag})
            if self.path.startswith("/images/"):
                if not self._authed():
                    return self._json(401, {"error": "bad token"})
                path = state.pages_dir / Path(self.path).name
                if path.stem in state.failing_images:
                    return self._json(500, {"error": "simulated failure"})
                if not path.exists():
                    return self._json(404, {"error": "no image"})
                data = path.read_bytes()
                self.send_response(200)
                self.send_header("Content-Type", "image/png")
                self.send_header("Content-Length", str(len(data)))
                self.end_headers()
                self.wfile.write(data)
                return
            self._json(404, {"error": "not found"})

    return Handler


def serve(state: MockState, port: int = 0) -> ThreadingHTTPServer:
    server = ThreadingHTTPServer(("127.0.0.1", port), make_handler(state))
    threading.Thread(target=server.serve_forever, daemon=True, name="mock-server").start()
    return server


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--pages", type=Path, default=Path(__file__).resolve().parents[2] / "web" / "out")
    ap.add_argument("--port", type=int, default=8787)
    ap.add_argument("--dwell", type=int, default=60)
    ap.add_argument("--auto-claim", type=int, default=0, help="claim automatically after N seconds")
    args = ap.parse_args()

    state = MockState(pages_dir=args.pages, dwell=args.dwell)
    server = serve(state, args.port)
    print(f"mock device API on http://127.0.0.1:{server.server_port}  (pages from {args.pages})")
    if args.auto_claim:
        time.sleep(args.auto_claim)
        state.claimed = True
        print("claimed")
    try:
        while True:
            time.sleep(3600)
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
