"""HTTP client for the device API (see docs/CONTRACTS.md)."""

from __future__ import annotations

import time
from dataclasses import dataclass
from email.utils import parsedate_to_datetime
from typing import Any
from urllib.parse import urljoin, urlsplit

import requests


class ApiError(Exception):
    """Network failure or unexpected response; the agent retries with backoff."""


class Unauthorized(ApiError):
    """Token rejected; the agent must register again."""


@dataclass
class SyncResult:
    changed: bool
    manifest: dict[str, Any] | None
    etag: str | None


class Api:
    def __init__(self, server_url: str, token: str | None = None, timeout: float = 20.0, session: requests.Session | None = None):
        self.server_url = server_url.rstrip("/")
        # (server time, our monotonic time) from the last response's Date header: the frame's clock
        # anchor. Monotonic, so a wall-clock change (netd setting the clock) can't double-correct.
        self.server_epoch: tuple[float, float] | None = None
        self.mono = time.monotonic  # the agent swaps in its own (tests use a fake one)
        self.token = token
        self.timeout = timeout
        self.session = session or requests.Session()
        self._origin = self._origin_of(self.server_url)

    @staticmethod
    def _origin_of(url: str) -> tuple[str, str]:
        parts = urlsplit(url)
        return parts.scheme, parts.netloc

    def _auth(self) -> dict[str, str]:
        return {"Authorization": f"Bearer {self.token}"} if self.token else {}

    def _request(self, method: str, path: str, **kw: Any) -> requests.Response:
        try:
            r = self.session.request(method, self.server_url + path, timeout=self.timeout, **kw)
        except requests.RequestException as e:
            raise ApiError(f"{method} {path}: {e}") from e
        date = r.headers.get("Date")
        if date:
            try:
                self.server_epoch = (parsedate_to_datetime(date).timestamp(), self.mono())
            except (TypeError, ValueError, IndexError):
                pass
        return r

    def register(self, hw_id: str, panel: str, agent_version: str) -> dict[str, Any]:
        r = self._request("POST", "/api/device/register", json={"hw_id": hw_id, "panel": panel, "agent_version": agent_version})
        if r.status_code != 200:
            raise ApiError(f"register: HTTP {r.status_code}")
        body = r.json()
        if not body.get("device_token"):
            raise ApiError("register: no device_token in response")
        return body

    def sync(self, etag: str | None) -> SyncResult:
        headers = self._auth()
        if etag:
            headers["If-None-Match"] = etag
        r = self._request("GET", "/api/device/sync", headers=headers)
        if r.status_code == 304:
            return SyncResult(changed=False, manifest=None, etag=etag)
        if r.status_code in (401, 403):
            raise Unauthorized(f"sync: HTTP {r.status_code}")
        if r.status_code != 200:
            raise ApiError(f"sync: HTTP {r.status_code}")
        try:
            body = r.json()
        except ValueError as e:
            raise ApiError("sync: response is not JSON") from e
        return SyncResult(changed=True, manifest=body, etag=r.headers.get("ETag"))

    def ack(self, payload: dict[str, Any]) -> None:
        r = self._request("POST", "/api/device/ack", headers=self._auth(), json=payload)
        if r.status_code in (401, 403):
            raise Unauthorized(f"ack: HTTP {r.status_code}")
        if r.status_code >= 300:
            raise ApiError(f"ack: HTTP {r.status_code}")

    def resolve(self, url: str) -> str:
        return urljoin(self.server_url + "/", url)

    def fetch_image(self, url: str) -> bytes:
        full = self.resolve(url)
        # Only our own server gets the token. Presigned storage URLs reject a second auth mechanism.
        headers = self._auth() if self._origin_of(full) == self._origin else {}
        try:
            r = self.session.get(full, headers=headers, timeout=self.timeout)
        except requests.RequestException as e:
            raise ApiError(f"image {url}: {e}") from e
        if r.status_code != 200:
            raise ApiError(f"image {url}: HTTP {r.status_code}")
        return r.content
