import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LocaleProvider } from "@opg/i18n";
import { RevealNextFrame } from "./RevealNextFrame";

const clock = { now: () => Date.now() };

function setup(nextAt: number | null) {
  const onNext = vi.fn<() => void>();
  const frame = (at: number | null, settledBy: string) => (
    <RevealNextFrame nextAt={at} clock={clock} settledBy={settledBy} onNext={onNext}>
      <input aria-label="game" />
    </RevealNextFrame>
  );
  const { rerender } = render(frame(nextAt, "reveal/1"), { wrapper: LocaleProvider });
  return { onNext, show: (at: number | null, settledBy: string) => rerender(frame(at, settledBy)) };
}

describe("RevealNextFrame", () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: 10_000 });
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("shows no button until the beat has landed", () => {
    setup(13_000);
    expect(screen.queryByRole("button", { name: "Next" })).toBeNull();
    act(() => void vi.advanceTimersByTime(2_900));
    expect(screen.queryByRole("button", { name: "Next" })).toBeNull();
    act(() => void vi.advanceTimersByTime(200));
    expect(screen.getByRole("button", { name: "Next" })).toBeDefined();
  });

  it("has no button at all without a beat to wait for", () => {
    setup(null);
    expect(screen.queryByRole("button", { hidden: true })).toBeNull();
  });

  it("sends once however often it is tapped", () => {
    const { onNext } = setup(9_000);
    const next = screen.getByRole("button", { name: "Next" });
    fireEvent.click(next);
    fireEvent.click(next);
    expect(onNext).toHaveBeenCalledTimes(1);
    expect(next).toHaveProperty("disabled", true);
  });

  it("is ready again for the next reveal, once that one lands", () => {
    const { onNext, show } = setup(9_000);
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    show(12_000, "reveal/2");
    expect(screen.queryByRole("button", { name: "Next" })).toBeNull();
    act(() => void vi.advanceTimersByTime(2_100));
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(onNext).toHaveBeenCalledTimes(2);
  });

  it("keeps the game mounted as the bar comes and goes", () => {
    const { show } = setup(null);
    const game = screen.getByLabelText("game");
    show(9_000, "reveal/1");
    expect(screen.getByLabelText("game")).toBe(game);
    show(null, "vote/2");
    expect(screen.getByLabelText("game")).toBe(game);
  });
});
