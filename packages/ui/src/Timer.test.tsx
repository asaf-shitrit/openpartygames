import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import type { ReactElement } from "react";
import { LocaleProvider } from "@opg/i18n";
import { TIMER_URGENT_MS, Timer } from "./Timer";
import type { ServerClock } from "./game-ui";
import { SoundProvider } from "./audio/SoundProvider";
import { FakeSoundEngine } from "./fixtures/audio";

afterEach(cleanup);

function clockAt(value: number): ServerClock {
  return { now: () => value };
}

function firstChild(container: HTMLElement): HTMLElement {
  const node = container.firstElementChild;
  if (!(node instanceof HTMLElement)) throw new Error("expected an element");
  return node;
}

function renderTimer(ui: ReactElement) {
  return render(<LocaleProvider>{ui}</LocaleProvider>);
}

function renderHebrewTimer(ui: ReactElement) {
  window.localStorage.setItem("opg:locale", "he");
  return render(<LocaleProvider>{ui}</LocaleProvider>);
}

const vibrateDescriptor = Object.getOwnPropertyDescriptor(navigator, "vibrate");

function stubVibrate(): ReturnType<typeof vi.fn<(input: VibratePattern) => boolean>> {
  const fn = vi.fn<(input: VibratePattern) => boolean>(() => true);
  Object.defineProperty(navigator, "vibrate", { configurable: true, value: fn });
  return fn;
}

function restoreVibrate(): void {
  if (vibrateDescriptor === undefined) {
    Reflect.deleteProperty(navigator, "vibrate");
    return;
  }
  Object.defineProperty(navigator, "vibrate", vibrateDescriptor);
}

describe("Timer", () => {
  it("shows dashes and a no-timer label without a deadline", () => {
    renderTimer(<Timer deadline={null} clock={clockAt(0)} />);
    expect(screen.getByText("--:--")).toBeTruthy();
    expect(screen.getByRole("timer").getAttribute("aria-label")).toBe(
      "No timer",
    );
    expect(screen.getByRole("timer").getAttribute("data-stage")).toBe("idle");
  });

  it("counts down in minutes and seconds", () => {
    renderTimer(<Timer deadline={65_000} clock={clockAt(5_000)} />);
    expect(screen.getByText("1:00")).toBeTruthy();
    expect(screen.getByRole("timer").getAttribute("aria-label")).toBe(
      "Time left 1:00",
    );
  });

  it("pads seconds and clamps expired timers at zero", () => {
    const { rerender } = renderTimer(<Timer deadline={69_000} clock={clockAt(0)} />);
    expect(screen.getByText("1:09")).toBeTruthy();
    rerender(
      <LocaleProvider>
        <Timer deadline={1_000} clock={clockAt(60_000)} />
      </LocaleProvider>,
    );
    expect(screen.getByText("0:00")).toBeTruthy();
    expect(screen.getByRole("timer").getAttribute("data-stage")).toBe("done");
  });

  it("uses the small phone styling below 120px", () => {
    const { container } = renderTimer(
      <Timer deadline={15_000} clock={clockAt(0)} size={78} />,
    );
    expect(screen.getByText("0:15").style.fontSize).toBe("22px");
    const path = container.querySelector("path");
    expect(path?.getAttribute("stroke-width")).toBe("4");
  });

  it.each([
    { size: 120, digits: "34px" },
    { size: 140, digits: "48px" },
    { size: 230, digits: "66px" },
  ])("draws $digits digits in a $size px ring", ({ size, digits }) => {
    renderTimer(<Timer deadline={15_000} clock={clockAt(0)} size={size} />);
    expect(screen.getByText("0:15").style.fontSize).toBe(digits);
  });

  it("uses the big TV styling at 120px and above", () => {
    const { container } = renderTimer(
      <Timer deadline={15_000} clock={clockAt(0)} size={150} />,
    );
    expect(screen.getByText("0:15").style.fontSize).toBe("48px");
    const path = container.querySelector("path");
    expect(path?.getAttribute("stroke-width")).toBe("3");
    expect(firstChild(container).style.width).toBe("150px");
  });

  it("merges a custom style", () => {
    const { container } = renderTimer(
      <Timer deadline={null} clock={clockAt(0)} style={{ marginTop: 8 }} />,
    );
    expect(firstChild(container).style.marginTop).toBe("8px");
  });
});

describe("Timer, in Hebrew", () => {
  afterEach(() => {
    window.localStorage.removeItem("opg:locale");
  });

  it("speaks the no-timer state as an open-ended condition, not an absence", () => {
    renderHebrewTimer(<Timer deadline={null} clock={clockAt(0)} />);
    expect(screen.getByRole("timer").getAttribute("aria-label")).toBe(
      "זמן פתוח",
    );
  });

  it("speaks the remaining time and the almost-out state", () => {
    renderHebrewTimer(<Timer deadline={4_000} clock={clockAt(0)} />);
    expect(screen.getByRole("timer").getAttribute("aria-label")).toBe(
      "נותרו 0:04, כמעט נגמר",
    );
  });
});

describe("Timer urgency", () => {
  it("pulses and reddens the ring in the last five seconds", () => {
    const { container } = renderTimer(
      <Timer deadline={4_000} clock={clockAt(0)} />,
    );
    const timer = screen.getByRole("timer");
    expect(timer.getAttribute("data-urgent")).toBe("true");
    expect(timer.getAttribute("data-stage")).toBe("urgent");
    expect(timer.className).toBe("opg-timer-urgent");
    expect(timer.getAttribute("aria-label")).toBe("Time left 0:04, almost out");
    expect(screen.getByText("0:04").getAttribute("style")).toContain(
      "var(--opg-marker)",
    );
    const path = container.querySelector("path");
    expect(path?.getAttribute("stroke")).toBe("var(--opg-marker)");
    expect(path?.getAttribute("stroke-dasharray")).toBe("7 5");
    // Phone ring is 4px normally, 6px while urgent.
    expect(path?.getAttribute("stroke-width")).toBe("6");
  });

  it("treats exactly five seconds left as urgent", () => {
    renderTimer(<Timer deadline={TIMER_URGENT_MS} clock={clockAt(0)} />);
    expect(screen.getByRole("timer").getAttribute("data-urgent")).toBe(
      "true",
    );
  });

  it("stays calm above the urgent threshold", () => {
    const { container } = renderTimer(
      <Timer deadline={TIMER_URGENT_MS + 1_000} clock={clockAt(0)} />,
    );
    const timer = screen.getByRole("timer");
    expect(timer.getAttribute("data-urgent")).toBeNull();
    expect(timer.getAttribute("data-stage")).toBe("hurry");
    expect(timer.className).toBe("");
    expect(timer.getAttribute("aria-label")).toBe("Time left 0:06");
    const path = container.querySelector("path");
    expect(path?.getAttribute("stroke")).toBe("#2B2B2B");
    expect(path?.getAttribute("stroke-dasharray")).toBeNull();
  });

  it("thickens the hurry-stage ring by one", () => {
    const { container } = renderTimer(
      <Timer deadline={9_000} clock={clockAt(0)} size={150} />,
    );
    const timer = screen.getByRole("timer");
    expect(timer.getAttribute("data-stage")).toBe("hurry");
    const path = container.querySelector("path");
    expect(path?.getAttribute("stroke-width")).toBe("4");
  });

  it("does not pulse an already expired timer", () => {
    renderTimer(<Timer deadline={1_000} clock={clockAt(60_000)} />);
    const timer = screen.getByRole("timer");
    expect(timer.getAttribute("data-urgent")).toBeNull();
    expect(timer.getAttribute("data-stage")).toBe("done");
    expect(timer.getAttribute("aria-label")).toBe("Time left 0:00");
  });

  it("thickens the big TV ring by two while urgent", () => {
    const { container } = renderTimer(
      <Timer deadline={2_000} clock={clockAt(0)} size={150} />,
    );
    const timer = screen.getByRole("timer");
    expect(timer.getAttribute("data-stage")).toBe("final");
    const path = container.querySelector("path");
    expect(path?.getAttribute("stroke-width")).toBe("5");
    expect(path?.getAttribute("stroke-dasharray")).toBe("7 5");
  });

  it("scales up the digits and marks the aria-label in the final stage", () => {
    renderTimer(<Timer deadline={2_000} clock={clockAt(0)} />);
    expect(screen.getByRole("timer").getAttribute("aria-label")).toBe(
      "Time left 0:02, almost out",
    );
    expect(screen.getByText("0:02").style.scale).toBe("1.25");
  });
});

describe("Timer cadence", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("renders aligned to whole seconds, not before", () => {
    let now = 7_500;
    const clock: ServerClock = { now: () => now };
    renderTimer(<Timer deadline={10_000} clock={clock} />);
    expect(screen.getByText("0:03")).toBeTruthy();

    // The next second boundary is 500ms away (now=8000, left=2000 -> "0:02").
    now = 7_900;
    act(() => {
      vi.advanceTimersByTime(400);
    });
    expect(screen.getByText("0:03")).toBeTruthy();

    now = 8_000;
    act(() => {
      vi.advanceTimersByTime(100);
    });
    expect(screen.getByText("0:02")).toBeTruthy();
  });

  it("does not schedule a timer without a deadline", () => {
    renderTimer(<Timer deadline={null} clock={clockAt(0)} />);
    act(() => {
      vi.advanceTimersByTime(5_000);
    });
    expect(screen.getByText("--:--")).toBeTruthy();
  });

  it("moves through every stage as time passes", () => {
    let now = 0;
    const clock: ServerClock = { now: () => now };
    renderTimer(<Timer deadline={12_000} clock={clock} />);
    const timer = screen.getByRole("timer");
    expect(timer.getAttribute("data-stage")).toBe("calm");

    now = 2_000;
    act(() => {
      vi.advanceTimersByTime(2_000);
    });
    expect(timer.getAttribute("data-stage")).toBe("hurry");

    now = 7_000;
    act(() => {
      vi.advanceTimersByTime(5_000);
    });
    expect(timer.getAttribute("data-stage")).toBe("urgent");

    now = 9_000;
    act(() => {
      vi.advanceTimersByTime(2_000);
    });
    expect(timer.getAttribute("data-stage")).toBe("final");

    now = 12_000;
    act(() => {
      vi.advanceTimersByTime(3_000);
    });
    expect(timer.getAttribute("data-stage")).toBe("done");
    expect(screen.getByText("0:00")).toBeTruthy();
  });
});

describe("Timer ticks", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    cleanup();
  });

  it("plays tick then tick-final crossing from 11s to 0s, never on mount", () => {
    let now = 0;
    const clock: ServerClock = { now: () => now };
    const engine = new FakeSoundEngine();
    renderTimer(
      <SoundProvider engine={engine}>
        <Timer deadline={11_000} clock={clock} ticks />
      </SoundProvider>,
    );
    expect(engine.plays).toHaveLength(0);

    for (let second = 10; second >= 1; second -= 1) {
      now = 11_000 - second * 1_000;
      act(() => {
        vi.advanceTimersByTime(1_000);
      });
    }

    const cues = engine.plays.map((play) => play.cue);
    expect(cues.filter((cue) => cue === "tick")).toHaveLength(7);
    expect(cues.filter((cue) => cue === "tick-final")).toHaveLength(3);
    expect(cues.slice(0, 7).every((cue) => cue === "tick")).toBe(true);
    expect(cues.slice(7)).toEqual(["tick-final", "tick-final", "tick-final"]);
  });

  it("plays no ticks when the ticks prop is off", () => {
    let now = 0;
    const clock: ServerClock = { now: () => now };
    const engine = new FakeSoundEngine();
    renderTimer(
      <SoundProvider engine={engine}>
        <Timer deadline={11_000} clock={clock} />
      </SoundProvider>,
    );
    now = 1_000;
    act(() => {
      vi.advanceTimersByTime(1_000);
    });
    expect(engine.plays).toHaveLength(0);
  });

  it("mounting mid-countdown plays nothing until the next second changes", () => {
    let now = 4_000;
    const clock: ServerClock = { now: () => now };
    const engine = new FakeSoundEngine();
    renderTimer(
      <SoundProvider engine={engine}>
        <Timer deadline={11_000} clock={clock} ticks />
      </SoundProvider>,
    );
    expect(engine.plays).toHaveLength(0);

    now = 5_000;
    act(() => {
      vi.advanceTimersByTime(1_000);
    });
    expect(engine.plays).toHaveLength(1);
    expect(engine.plays[0]?.cue).toBe("tick");
  });
});

describe("Timer haptics", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    restoreVibrate();
  });

  it("buzzes once per second only in the final stage, never on mount", () => {
    const vibrate = stubVibrate();
    let now = 0;
    const clock: ServerClock = { now: () => now };
    renderTimer(<Timer deadline={4_000} clock={clock} haptics />);
    expect(vibrate).not.toHaveBeenCalled();

    // 4s left at mount (urgent, not final yet): entering final at 3s fires immediately,
    // since it's a live change, not the mounted value itself.
    now = 1_000;
    act(() => {
      vi.advanceTimersByTime(1_000);
    });
    expect(vibrate).toHaveBeenCalledTimes(1);

    now = 2_000;
    act(() => {
      vi.advanceTimersByTime(1_000);
    });
    expect(vibrate).toHaveBeenCalledTimes(2);

    now = 3_000;
    act(() => {
      vi.advanceTimersByTime(1_000);
    });
    expect(vibrate).toHaveBeenCalledTimes(3);
  });

  it("mounting already in the final stage plays nothing until the next second changes", () => {
    const vibrate = stubVibrate();
    let now = 2_000;
    const clock: ServerClock = { now: () => now };
    renderTimer(<Timer deadline={4_000} clock={clock} haptics />);
    expect(vibrate).not.toHaveBeenCalled();

    now = 3_000;
    act(() => {
      vi.advanceTimersByTime(1_000);
    });
    expect(vibrate).toHaveBeenCalledTimes(1);
  });

  it("never buzzes without the haptics prop", () => {
    const vibrate = stubVibrate();
    let now = 1_000;
    const clock: ServerClock = { now: () => now };
    renderTimer(<Timer deadline={4_000} clock={clock} />);
    now = 2_000;
    act(() => {
      vi.advanceTimersByTime(1_000);
    });
    expect(vibrate).not.toHaveBeenCalled();
  });
});

function liveRegion(container: HTMLElement): HTMLElement {
  const el = container.querySelector('[aria-live="polite"]');
  if (!(el instanceof HTMLElement)) throw new Error("missing live region");
  return el;
}

describe("Timer final-stage announcement", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("has an empty polite live region before the final stage", () => {
    const { container } = renderTimer(
      <Timer deadline={12_000} clock={clockAt(0)} />,
    );
    const region = liveRegion(container);
    expect(region.getAttribute("aria-live")).toBe("polite");
    expect(region.textContent).toBe("");
  });

  it("announces exactly once on entering the final stage, unconditionally (no ticks/haptics needed)", () => {
    let now = 0;
    const clock: ServerClock = { now: () => now };
    const { container } = renderTimer(<Timer deadline={4_000} clock={clock} />);
    expect(liveRegion(container).textContent).toBe("");

    // 4s left at mount (urgent). Entering final (<=3s) at now=1000 should announce once.
    now = 1_000;
    act(() => {
      vi.advanceTimersByTime(1_000);
    });
    expect(liveRegion(container).textContent).toBe("Almost out of time");

    // Staying in the final stage every following second must not add a running commentary.
    now = 2_000;
    act(() => {
      vi.advanceTimersByTime(1_000);
    });
    expect(liveRegion(container).textContent).toBe("Almost out of time");
    now = 3_000;
    act(() => {
      vi.advanceTimersByTime(1_000);
    });
    expect(liveRegion(container).textContent).toBe("Almost out of time");
  });

  it("says nothing when it mounts already in the final stage", () => {
    let now = 2_000;
    const clock: ServerClock = { now: () => now };
    const { container } = renderTimer(<Timer deadline={4_000} clock={clock} />);
    expect(liveRegion(container).textContent).toBe("");
    now = 3_000;
    act(() => {
      vi.advanceTimersByTime(1_000);
    });
    // Never entered the final stage live (it was already final on mount), so still nothing.
    expect(liveRegion(container).textContent).toBe("");
  });

  it("re-announces on a second final stage even with identical wording", () => {
    let now = 0;
    const clock: ServerClock = { now: () => now };
    const { container, rerender } = renderTimer(
      <Timer deadline={4_000} clock={clock} />,
    );
    now = 3_000;
    act(() => {
      vi.advanceTimersByTime(3_000);
    });
    const firstRaw = liveRegion(container).innerHTML;
    expect(liveRegion(container).textContent).toBe("Almost out of time");

    // A fresh round: a new deadline further out, then counting back down into final again.
    now = 3_000;
    rerender(
      <LocaleProvider>
        <Timer deadline={13_000} clock={clock} />
      </LocaleProvider>,
    );
    now = 10_000;
    act(() => {
      vi.advanceTimersByTime(7_000);
    });
    // The spoken text reads the same both times (an invisible, unspoken marker may differ), but
    // the raw DOM content must actually change between the two announcements, or a screen
    // reader sees no mutation and says nothing the second time.
    expect(liveRegion(container).textContent?.replace(/[​]/g, "")).toBe(
      "Almost out of time",
    );
    expect(liveRegion(container).innerHTML).not.toBe(firstRaw);
  });
});

describe("Timer ring", () => {
  it("without startedAt, there is no progress circle", () => {
    const { container } = renderTimer(
      <Timer deadline={10_000} clock={clockAt(0)} />,
    );
    expect(container.querySelectorAll("path")).toHaveLength(1);
  });

  it("draws a draining progress circle with a duration and negative delay", () => {
    const { container } = renderTimer(
      <Timer deadline={10_000} clock={clockAt(3_000)} startedAt={0} />,
    );
    const paths = container.querySelectorAll("path");
    expect(paths).toHaveLength(2);
    const progress = paths[1];
    expect(progress?.classList.contains("opg-ring-drain")).toBe(true);
    expect(progress?.getAttribute("stroke-dasharray")).toBe("100");
    expect(progress?.getAttribute("pathLength")).toBe("100");
    const inlineStyle = progress?.getAttribute("style") ?? "";
    expect(inlineStyle).toContain("animation-duration: 10000ms");
    expect(inlineStyle).toContain("animation-delay: -3000ms");
  });

  it("restarts the ring cleanly when the deadline is pulled in and re-anchored", () => {
    // RoomCore re-anchors timerStartedAt when a game shortens a phase (the left-player
    // grace: 30s -> 8s). A CSS animation whose delay and duration change in place keeps its
    // old start time, so the ring would land at an arbitrary fraction. A fresh element starts
    // at the new, honest 8s ring.
    const tree = (deadline: number, startedAt: number) => (
      <LocaleProvider>
        <Timer deadline={deadline} clock={clockAt(12_000)} startedAt={startedAt} />
      </LocaleProvider>
    );
    const { container, rerender } = render(tree(30_000, 0));
    const before = container.querySelectorAll("path")[1];
    expect(screen.getByText("0:18")).toBeTruthy();
    expect(before?.getAttribute("style") ?? "").toContain("animation-delay: -12000ms");

    rerender(tree(20_000, 12_000));
    const after = container.querySelectorAll("path")[1];
    expect(after).not.toBe(before);
    const style = after?.getAttribute("style") ?? "";
    expect(style).toContain("animation-duration: 8000ms");
    expect(style).toMatch(/animation-delay: -?0ms/);
    expect(screen.getByText("0:08")).toBeTruthy();
    expect(screen.getByRole("timer").getAttribute("data-stage")).toBe("hurry");
  });

  it("never shows negative time or a negative delay when the deadline jumps behind the clock", () => {
    const { container } = renderTimer(
      <Timer deadline={5_000} clock={clockAt(9_000)} startedAt={8_000} />,
    );
    expect(screen.getByText("0:00")).toBeTruthy();
    expect(container.querySelectorAll("path")[1]?.getAttribute("style") ?? "").not.toContain("NaN");
  });
});
