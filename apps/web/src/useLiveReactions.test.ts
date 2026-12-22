import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { REACTION_SLOTS } from "@opg/ui";
import { placeReaction, REACTION_SHOWN_MS, useLiveReactions } from "./useLiveReactions";
import type { LiveReaction } from "./useLiveReactions";

function fill(count: number): LiveReaction[] {
  let live: LiveReaction[] = [];
  for (let key = 0; key < count; key += 1) {
    live = placeReaction(live, { key, playerId: "p1", reaction: "clap" });
  }
  return live;
}

function advance(ms: number): void {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("placeReaction", () => {
  it("gives each reaction its own slot, then replaces the oldest", () => {
    expect(fill(REACTION_SLOTS).map((each) => each.slot)).toEqual([0, 1, 2, 3]);
    expect(fill(REACTION_SLOTS + 2).map((each) => [each.key, each.slot])).toEqual([
      [2, 2],
      [3, 3],
      [4, 0],
      [5, 1],
    ]);
  });

  it("fills a gap before anything else moves", () => {
    const gap = fill(3).filter((each) => each.slot !== 1);
    const placed = placeReaction(gap, { key: 9, playerId: "p2", reaction: "sus" });
    expect(placed.map((each) => [each.key, each.slot])).toEqual([
      [0, 0],
      [2, 2],
      [9, 1],
    ]);
  });
});

describe("useLiveReactions", () => {
  it("shows each reaction for its own while, whatever comes after it", () => {
    const { result } = renderHook(() => useLiveReactions());
    act(() => result.current.add("p1", "haha"));
    advance(REACTION_SHOWN_MS / 2);
    act(() => result.current.add("p2", "whoa"));
    expect(result.current.reactions.map((each) => each.reaction)).toEqual(["haha", "whoa"]);
    advance(REACTION_SHOWN_MS / 2);
    expect(result.current.reactions.map((each) => each.reaction)).toEqual(["whoa"]);
    advance(REACTION_SHOWN_MS / 2);
    expect(result.current.reactions).toEqual([]);
  });

  it("leaves no timer running once the screen is gone", () => {
    const { result, unmount } = renderHook(() => useLiveReactions());
    act(() => result.current.add("p1", "haha"));
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
});
