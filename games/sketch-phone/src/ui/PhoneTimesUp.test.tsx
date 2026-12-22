// @vitest-environment happy-dom
// "Time's up!" is worked out by the phone alone, so these play the clock and the room's next view.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import type { ServerClock } from "@opg/ui";
import { en, LocaleProvider } from "@opg/i18n";
import type { SketchAction, SketchPlayerView } from "../state";
import { Phone } from "./Phone";
import { mirrorKey } from "./PhoneDraw";
import { sketchPhonePlayerPreviews } from "./preview";
import { PIG_ON_PANCAKE } from "./sample-doodles";
import { TIMES_UP_HOLD_MS } from "./useTimesUp";

const START = 1_735_689_600_000;
const ROUND_MS = 10_000;
let now = START;
const CLOCK: ServerClock = { now: () => now };

beforeEach(() => {
  now = START;
  vi.useFakeTimers();
});

afterEach(() => {
  cleanup();
  window.sessionStorage.clear();
  vi.useRealTimers();
});

function previewOf(label: string) {
  const preview = sketchPhonePlayerPreviews.find((each) => each.label === label);
  if (preview === undefined) throw new Error(`no phone preview called ${label}`);
  return preview;
}

const DRAWING = previewOf("Phone: Sam drawing round 4");
const NEXT = previewOf("Phone: Noa describing round 5, words typed");
const send = vi.fn<(action: SketchAction) => void>();

function screenOf(view: SketchPlayerView, deadline: number | null) {
  return (
    <LocaleProvider>
      <Phone
        view={view}
        room={DRAWING.room}
        deadline={deadline}
        timerStartedAt={START}
        clock={CLOCK}
        send={send}
        stage={null}
      />
    </LocaleProvider>
  );
}

function pass(ms: number) {
  now += ms;
  act(() => {
    vi.advanceTimersByTime(ms);
  });
}

describe("Time's up", () => {
  it("shows at 0:00 with the drawing as it stood, then gives way to the next round", () => {
    const key = mirrorKey(DRAWING.room.code, DRAWING.view.myLinkId ?? "", DRAWING.view.gameStartedAt ?? START);
    window.sessionStorage.setItem(key, JSON.stringify(PIG_ON_PANCAKE));
    const drawn = { ...DRAWING.view, myStrokeCount: PIG_ON_PANCAKE.s.length };
    const { rerender } = render(screenOf(drawn, START + ROUND_MS));
    expect(screen.queryByText(en.sketchPhone.timesUp)).toBeNull();

    pass(ROUND_MS);
    expect(screen.getByText(en.sketchPhone.timesUp)).toBeTruthy();
    expect(screen.getByText("Sam's drawing")).toBeTruthy();
    expect(screen.getByText(/^We sent .+ what you had\.$/)).toBeTruthy();
    expect(screen.getByText(en.sketchPhone.nextRoundSoon)).toBeTruthy();

    // The room starts the next round at once; the message stays just long enough to be read.
    rerender(screenOf(NEXT.view, now + ROUND_MS));
    expect(screen.getByText(en.sketchPhone.timesUp)).toBeTruthy();
    pass(TIMES_UP_HOLD_MS);
    expect(screen.queryByText(en.sketchPhone.timesUp)).toBeNull();
    expect(screen.getByText(en.sketchPhone.whatIsThis)).toBeTruthy();
  });

  it("claims nothing was sent when nothing was", () => {
    render(screenOf({ ...DRAWING.view, myStrokeCount: 0 }, START));
    expect(screen.getByText(en.sketchPhone.timesUpNothing)).toBeTruthy();
    expect(screen.queryByText(/^We sent/)).toBeNull();
  });

  it("still holds when the room closes the round a moment before the phone's own clock", () => {
    const { rerender } = render(screenOf(DRAWING.view, START + ROUND_MS));
    pass(ROUND_MS - 500);
    rerender(screenOf(NEXT.view, now + ROUND_MS));
    expect(screen.getByText(en.sketchPhone.timesUp)).toBeTruthy();
  });

  it("stays away when the VIP skips the round with time left", () => {
    const { rerender } = render(screenOf(DRAWING.view, START + ROUND_MS));
    pass(ROUND_MS / 2);
    rerender(screenOf(NEXT.view, now + ROUND_MS));
    expect(screen.queryByText(en.sketchPhone.timesUp)).toBeNull();
    expect(screen.getByText(en.sketchPhone.whatIsThis)).toBeTruthy();
  });

  it("never tells a player who handed in, or who has no link, that they ran out", () => {
    const { rerender } = render(screenOf({ ...DRAWING.view, myDone: true }, START));
    expect(screen.queryByText(en.sketchPhone.timesUp)).toBeNull();
    rerender(screenOf({ ...DRAWING.view, myLinkId: null }, START));
    expect(screen.queryByText(en.sketchPhone.timesUp)).toBeNull();
  });
});
