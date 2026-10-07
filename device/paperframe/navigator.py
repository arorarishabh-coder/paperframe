"""Page/item navigation state machine. Pure logic; time is passed in (monotonic seconds)."""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any


@dataclass
class Item:
    id: str
    etag: str
    image_url: str
    overlays: list[dict[str, Any]] = field(default_factory=list)


@dataclass
class Page:
    type: str
    items: list[Item]
    dwell_sec: float | None = None
    item_interval_sec: float = 0
    rotate_on_visit: bool = False  # show the next item each time the page comes up (the Briefing)


@dataclass
class NavConfig:
    auto_advance: bool = True
    page_dwell_sec: float = 60
    manual_hold_sec: float = 300
    pinned_page: str | None = None
    pinned_item: str | None = None


def parse_pages(manifest: dict[str, Any], available: set[str] | None = None) -> list[Page]:
    """Build pages from a sync manifest, keeping only items whose bitmap we have (if `available` is given)."""
    pages: list[Page] = []
    for p in manifest.get("pages", []):
        items = [
            Item(id=str(i["id"]), etag=str(i["etag"]), image_url=str(i["image_url"]), overlays=list(i.get("overlays") or []))
            for i in p.get("items", [])
            if i.get("id") and i.get("etag") and i.get("image_url") and (available is None or i["etag"] in available)
        ]
        if items:
            pages.append(
                Page(
                    type=str(p["type"]),
                    items=items,
                    dwell_sec=p.get("dwell_sec"),
                    item_interval_sec=float(p.get("item_interval_sec") or 0),
                    rotate_on_visit=bool(p.get("rotate_on_visit")),
                )
            )
    return pages


def parse_nav_config(config: dict[str, Any]) -> NavConfig:
    pinned = config.get("pinned") or {}
    return NavConfig(
        auto_advance=bool(config.get("auto_advance", True)),
        page_dwell_sec=float(config.get("page_dwell_sec", 60)),
        manual_hold_sec=float(config.get("manual_hold_sec", 300)),
        pinned_page=pinned.get("page"),
        pinned_item=pinned.get("item_id"),
    )


class Navigator:
    def __init__(self) -> None:
        self.pages: list[Page] = []
        self.cfg = NavConfig()
        self.page_idx = 0
        self.item_idx: dict[str, int] = {}  # per page type, so returning to a page resumes where it was
        self.page_since = 0.0  # when the current page was entered (or dwell restarted)
        self.item_since: dict[str, float] = {}  # last rotation per page type
        self.hold_until = 0.0  # auto-advance paused until this time after a button press

    # ---- loading ----
    def load(self, pages: list[Page], cfg: NavConfig, now: float, prefer: tuple[str | None, str | None] = (None, None)) -> None:
        """Swap in a new manifest, staying on the same page/item where it still exists."""
        cur_type, cur_item = self.current_ids() if self.pages else prefer
        self.pages = pages
        self.cfg = cfg
        if not pages:
            self.page_idx = 0
            return

        types = [p.type for p in pages]
        if cur_type in types:
            self.page_idx = types.index(cur_type)
        else:
            self.page_idx = 0
            self.page_since = now

        for p in pages:
            ids = [i.id for i in p.items]
            self.item_since.setdefault(p.type, now)
            if cfg.pinned_page == p.type and cfg.pinned_item in ids:
                self.item_idx[p.type] = ids.index(cfg.pinned_item)
            elif p.type == cur_type and cur_item in ids:
                self.item_idx[p.type] = ids.index(cur_item)
            else:
                self.item_idx[p.type] = min(self.item_idx.get(p.type, 0), len(ids) - 1)

    # ---- reading ----
    def current(self) -> tuple[Page, Item] | None:
        if not self.pages:
            return None
        page = self.pages[self.page_idx]
        return page, page.items[self.item_idx.get(page.type, 0)]

    def current_ids(self) -> tuple[str | None, str | None]:
        cur = self.current()
        return (cur[0].type, cur[1].id) if cur else (None, None)

    def _dwell(self, page: Page) -> float:
        return float(page.dwell_sec or self.cfg.page_dwell_sec)

    def _pinned(self, page: Page) -> bool:
        return self.cfg.pinned_page == page.type and any(i.id == self.cfg.pinned_item for i in page.items)

    def _arrive(self) -> None:
        """Entering a page: a rotate-on-visit page moves on to its next item."""
        page = self.pages[self.page_idx]
        if page.rotate_on_visit and len(page.items) > 1:
            self.item_idx[page.type] = (self.item_idx.get(page.type, 0) + 1) % len(page.items)

    # ---- manual navigation (buttons) ----
    def _manual(self, now: float) -> None:
        self.hold_until = now + self.cfg.manual_hold_sec
        self.page_since = now

    def move_page(self, step: int, now: float) -> bool:
        if len(self.pages) < 2:
            return False
        self.page_idx = (self.page_idx + step) % len(self.pages)
        self._arrive()
        self._manual(now)
        return True

    def go_to(self, page_type: str, now: float) -> bool:
        """Jump to a page by type ("Show on frame" in the app) and hold it like a button press."""
        types = [p.type for p in self.pages]
        if page_type not in types:
            return False
        if types.index(page_type) != self.page_idx:
            self.page_idx = types.index(page_type)
            self._arrive()
        self._manual(now)
        return True

    def show_item(self, page_type: str, item_id: str, now: float) -> bool:
        """Show one exact item (story time: the page the phone turned to) and hold it."""
        for pi, p in enumerate(self.pages):
            if p.type != page_type:
                continue
            ids = [i.id for i in p.items]
            if item_id not in ids:
                return False
            self.page_idx = pi
            self.item_idx[p.type] = ids.index(item_id)
            self.item_since[p.type] = now
            self._manual(now)
            return True
        return False

    def move_item(self, step: int, now: float) -> bool:
        cur = self.current()
        if not cur or len(cur[0].items) < 2:
            return False
        page = cur[0]
        self.item_idx[page.type] = (self.item_idx.get(page.type, 0) + step) % len(page.items)
        self.item_since[page.type] = now
        self._manual(now)
        return True

    # ---- time ----
    def tick(self, now: float) -> bool:
        """Advance whatever is due. Returns True if what should be on the glass changed."""
        before = self.current_ids()

        # Items rotate on wall time even on hidden pages (a photo changes every ~13 min regardless of visits).
        for p in self.pages:
            if p.item_interval_sec > 0 and len(p.items) > 1 and not self._pinned(p):
                since = self.item_since.get(p.type, now)
                if now - since >= p.item_interval_sec:
                    steps = int((now - since) // p.item_interval_sec)
                    self.item_idx[p.type] = (self.item_idx.get(p.type, 0) + steps) % len(p.items)
                    self.item_since[p.type] = since + steps * p.item_interval_sec

        if self.cfg.auto_advance and len(self.pages) > 1 and now >= self.hold_until:
            page = self.pages[self.page_idx]
            if now - self.page_since >= self._dwell(page):
                self.page_idx = (self.page_idx + 1) % len(self.pages)
                self.page_since = now
                self._arrive()

        return self.current_ids() != before

    def next_deadline(self, now: float) -> float | None:
        """Earliest time `tick` could change something."""
        deadlines: list[float] = []
        for p in self.pages:
            if p.item_interval_sec > 0 and len(p.items) > 1 and not self._pinned(p):
                deadlines.append(self.item_since.get(p.type, now) + p.item_interval_sec)
        if self.cfg.auto_advance and len(self.pages) > 1:
            page = self.pages[self.page_idx]
            deadlines.append(max(self.page_since + self._dwell(page), self.hold_until))
        return min(deadlines) if deadlines else None
