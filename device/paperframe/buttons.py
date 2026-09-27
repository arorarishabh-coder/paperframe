"""Physical buttons (gpiozero) and a stdin stand-in for mock mode. Both push events onto a queue."""

from __future__ import annotations

import logging
import queue
import sys
import threading

log = logging.getLogger(__name__)

EVENTS = {"up": "page_prev", "down": "page_next", "left": "item_prev", "right": "item_next"}
KEYS = {"w": "page_prev", "s": "page_next", "a": "item_prev", "d": "item_next", "r": "sync_now", "q": "quit"}


class GpioButtons:
    def __init__(self, pins: dict[str, int], events: "queue.Queue[str]"):
        from gpiozero import Button  # Pi only

        self._buttons = []
        for name, pin in pins.items():
            ev = EVENTS.get(name)
            if not ev:
                log.warning("unknown button %r ignored", name)
                continue
            b = Button(pin, pull_up=True, bounce_time=0.05)
            b.when_pressed = lambda ev=ev: events.put(ev)
            self._buttons.append(b)
        log.info("buttons ready on GPIO %s", pins)

    def close(self) -> None:
        for b in self._buttons:
            b.close()


class KeyboardButtons:
    """w/s = page up/down, a/d = item left/right, r = sync now, q = quit (press Enter after each)."""

    def __init__(self, events: "queue.Queue[str]"):
        def run() -> None:
            for line in sys.stdin:
                for ch in line.strip().lower():
                    if ch in KEYS:
                        events.put(KEYS[ch])

        threading.Thread(target=run, daemon=True, name="keyboard").start()
        log.info("keyboard navigation: w/s pages, a/d items, r sync, q quit")

    def close(self) -> None:
        pass


def open_buttons(pins: dict[str, int] | None, keyboard: bool, events: "queue.Queue[str]"):
    if keyboard:
        return KeyboardButtons(events)
    if not pins:
        return None
    try:
        return GpioButtons(pins, events)
    except Exception as e:  # no gpiozero / not a Pi: run without buttons, auto-advance still works
        log.warning("buttons unavailable (%s); continuing without them", e)
        return None
