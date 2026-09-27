"""Entry point: `python -m paperframe [--config PATH]`."""

from __future__ import annotations

import argparse
import logging
import queue
import signal
import sys
from pathlib import Path

from .agent import Agent, RingLog
from .buttons import open_buttons
from .config import load
from .display import open_display


def main() -> int:
    parser = argparse.ArgumentParser(prog="paperframe", description="Paperframe e-ink device agent")
    parser.add_argument("--config", type=Path, help="path to agent.toml (default /etc/paperframe/agent.toml)")
    args = parser.parse_args()

    cfg = load(args.config)
    ring = RingLog()
    logging.basicConfig(level=cfg.log_level, stream=sys.stdout, format="%(levelname)s %(name)s: %(message)s")
    logging.getLogger().addHandler(ring)
    logging.getLogger("urllib3").setLevel(logging.WARNING)

    events: queue.Queue[str] = queue.Queue()
    display = open_display(cfg.display, cfg.width, cfg.height, cfg.mock_out)
    buttons = open_buttons(cfg.buttons, cfg.keyboard, events)
    agent = Agent(cfg, display, events=events, ring=ring)

    def stop(*_: object) -> None:
        events.put("quit")

    signal.signal(signal.SIGTERM, stop)
    signal.signal(signal.SIGINT, stop)
    try:
        agent.run()
    finally:
        if buttons:
            buttons.close()
        display.close()  # the last frame stays on the glass
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
