"""Story time: the frame follows the phone's page turns through a waiting request (story.py)."""

from __future__ import annotations

import queue
import time

from test_agent import boot_claimed

BOOK = ["home", "weather", "portfolio"]  # sample bitmaps stand in for the book's pages


def wait_event(agent, want: str, timeout: float = 5.0) -> bool:
    end = time.time() + timeout
    while time.time() < end:
        try:
            ev = agent.events.get(timeout=0.2)
        except queue.Empty:
            continue
        if ev == want:
            agent.handle(ev)
            return True
        agent.handle(ev)
    return False


def open_book(state, agent, clock):
    state.story = {"seq": 1, "page": 0, "items": BOOK}
    state.push_id, state.push_page = "push-story", "story"
    clock.advance(1)
    agent.next_sync_at = 0
    agent.step()


def test_a_story_shows_only_the_book_and_follows_page_turns(server, make_agent, clock):
    state, agent, display = boot_claimed(server, make_agent)
    open_book(state, agent, clock)
    assert [p.type for p in agent.nav.pages] == ["story"]
    assert agent.nav.current_ids() == ("story", "home")  # the page the phone is on
    assert display.frames[-1][1] is False  # opening the book: a clean full refresh
    assert agent.story.running
    acks = len(state.acks)

    frames = len(display.frames)
    t0 = time.time()
    state.story = {**state.story, "seq": 2, "page": 1}  # the phone taps Next
    assert wait_event(agent, "story")
    assert time.time() - t0 < 1.5  # the waiting request answers at once (the real one polls every 150 ms)
    assert agent.nav.current_ids() == ("story", "weather")
    assert len(display.frames) == frames + 1 and display.frames[-1][1] is True  # a fast partial flip
    assert len(state.acks) == acks  # no server round trip between pages

    state.story = {**state.story, "seq": 3, "page": 0}  # Back
    assert wait_event(agent, "story")
    assert agent.nav.current_ids() == ("story", "home")


def test_taps_faster_than_the_network_land_on_the_last_page(server, make_agent, clock):
    state, agent, display = boot_claimed(server, make_agent)
    open_book(state, agent, clock)
    state.story = {**state.story, "seq": 4, "page": 2}  # three quick taps: only the latest counts
    assert wait_event(agent, "story")
    assert agent.nav.current_ids() == ("story", "portfolio")


def test_every_sixth_turn_is_a_full_refresh(server, make_agent, clock):
    state, agent, display = boot_claimed(server, make_agent)
    open_book(state, agent, clock)
    kinds = []
    for n in range(6):
        state.story = {**state.story, "seq": 10 + n, "page": (n + 1) % 3}
        assert wait_event(agent, "story")
        kinds.append(display.frames[-1][1])
    assert kinds.count(False) == 1  # one ghost-clearing full refresh in six turns


def test_ending_the_story_brings_the_pages_back(server, make_agent, clock):
    state, agent, display = boot_claimed(server, make_agent)
    open_book(state, agent, clock)
    state.story = None
    state.push_id, state.push_page = "push-end", None
    assert wait_event(agent, "sync_now")
    agent.step()
    assert "home" in [p.type for p in agent.nav.pages] and "story" not in [p.type for p in agent.nav.pages]
    deadline = time.time() + 2
    while agent.story.running and time.time() < deadline:
        time.sleep(0.05)
    assert not agent.story.running


def test_no_story_no_listener(server, make_agent):
    state, agent, display = boot_claimed(server, make_agent)
    assert not agent.story.running and state.story_waits == 0


def test_check_ins_can_be_twenty_seconds(server, make_agent, clock):
    state, agent, display = boot_claimed(server, make_agent)
    state.poll_sec = 20
    agent.next_sync_at = 0
    agent.step()
    assert agent.next_sync_at - agent.mono() == 20  # 0.2.3: the minimum is 10 s (was 30)


def test_stopping_and_restarting_quickly_keeps_following(server, make_agent, clock):
    # Switching books: the old listener is still inside a wait when the new book arrives.
    state, agent, display = boot_claimed(server, make_agent)
    open_book(state, agent, clock)
    agent.story.follow(None)  # a manifest without the book (mid-switch)
    agent.story.follow({"seq": 1, "item_id": "home", "wait_url": "/api/device/story/wait"})
    assert agent.story.running
    state.story = {**state.story, "seq": 9, "page": 2}
    assert wait_event(agent, "story")
    assert agent.nav.current_ids() == ("story", "portfolio")
