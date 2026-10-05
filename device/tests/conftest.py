from __future__ import annotations

import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "tools"))

from mock_server import MockState, serve  # noqa: E402
from paperframe.agent import Agent  # noqa: E402
from paperframe.config import AgentConfig  # noqa: E402
from paperframe.display import MockDisplay  # noqa: E402

PAGES = ROOT.parent / "web" / "out"


class FakeClock:
    """Drives both monotonic time and wall time, so tests can jump minutes instantly."""

    def __init__(self, start: datetime):
        self.t = 1000.0
        self._start = start

    def mono(self) -> float:
        return self.t

    def wall(self, tz):
        return (self._start + timedelta(seconds=self.t - 1000.0)).astimezone(tz)

    def advance(self, seconds: float) -> None:
        self.t += seconds


@pytest.fixture
def pages_dir() -> Path:
    if not (PAGES / "home.png").exists():
        pytest.skip("run `npm run render:samples` in web/ first")
    return PAGES


@pytest.fixture
def server(pages_dir):
    state = MockState(pages_dir=pages_dir, timezone="UTC")
    srv = serve(state)
    yield state, f"http://127.0.0.1:{srv.server_port}"
    srv.shutdown()


@pytest.fixture
def clock():
    # 10:30:05 UTC on the design's sample date
    return FakeClock(datetime(2026, 9, 22, 10, 30, 5, tzinfo=timezone.utc))


@pytest.fixture
def make_agent(tmp_path, clock):
    def make(url: str, state_dir: Path | None = None, ntp_synced=lambda: True, net_status=lambda: {}) -> tuple[Agent, MockDisplay]:
        # By default the clock is "NTP synced" and netd isn't running: the behaviour before 2026-10-04.
        sd = state_dir or tmp_path / "state"
        cfg = AgentConfig(server_url=url, state_dir=sd, display="mock", mock_out=tmp_path / "frames", buttons=None)
        display = MockDisplay(tmp_path / "frames", 800, 480)
        agent = Agent(cfg, display, monotonic=clock.mono, wallclock=clock.wall, ntp_synced=ntp_synced, net_status=net_status)
        return agent, display

    return make
