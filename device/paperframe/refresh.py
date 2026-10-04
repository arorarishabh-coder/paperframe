"""When to do a full (flashing) refresh to clear ghosting, and when a partial one is enough."""

from __future__ import annotations


class RefreshPolicy:
    """Full refresh on first draw, then every `full_every` content changes.

    Clock ticks change only a small area, so they are counted separately and force a full
    refresh far less often (default: hourly at one tick per minute).
    """

    def __init__(self, full_every: int = 8, overlay_full_every: int = 60):
        self.full_every = max(1, full_every)
        self.overlay_full_every = max(1, overlay_full_every)
        self._content = 0
        self._overlay = 0
        self._first = True

    def note_full(self) -> None:
        """A full refresh happened anyway (grey content always needs one): restart both counters."""
        self._content = self._overlay = 0
        self._first = False

    def set_full_every(self, n: int) -> None:
        self.full_every = max(1, int(n))

    def decide(self, kind: str, force_full: bool = False, allow_full: bool = True) -> bool:
        """Return True for a full refresh. `kind` is "content" or "overlay".

        With allow_full=False (quiet hours) the answer is always partial; a full refresh that
        came due is deferred to the first refresh where it's allowed, since counters keep counting.
        """
        if not allow_full:
            if kind == "overlay":
                self._overlay += 1
            else:
                self._content += 1
            return False
        if self._first or force_full:
            self._first = False
            self._content = self._overlay = 0
            return True
        if self._content >= self.full_every or self._overlay >= self.overlay_full_every:
            self._content = self._overlay = 0  # a full refresh deferred during quiet hours
            return True
        if kind == "overlay":
            self._overlay += 1
            if self._overlay >= self.overlay_full_every:
                self._content = self._overlay = 0
                return True
            return False
        self._content += 1
        if self._content >= self.full_every:
            self._content = self._overlay = 0
            return True
        return False
