import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { LocaleProvider } from "@opg/i18n";
import { PhoneStrip, TvHeader } from "./chrome";
import { PhoneScreen } from "./layout";
import { HAPTIC_PATTERNS } from "./haptics";
import { SoundProvider } from "./audio/SoundProvider";
import { FakeSoundEngine } from "./fixtures/audio";

afterEach(() => {
  cleanup();
  window.localStorage.removeItem("opg:locale");
});

function phone(finalRoundsLeft?: number | null) {
  return (
    <LocaleProvider>
      <PhoneScreen finalRoundsLeft={finalRoundsLeft}>
        <PhoneStrip gameName="Quip Clash" progress="Round 5 of 6" />
      </PhoneScreen>
    </LocaleProvider>
  );
}

describe("the final-round badge", () => {
  it("is on the strip only while the round is doubled, beside the round number", () => {
    const { container, rerender } = render(phone(null));
    expect(container.textContent).toBe("Quip ClashRound 5 of 6");
    rerender(phone(1));
    expect(container.textContent).toBe("Quip ClashRound 5 of 62×Final Round!All points are doubled.");
  });

  it("says rounds while more than one doubled round is left", () => {
    render(phone(2));
    expect(screen.getByText("Final Rounds!")).toBeTruthy();
    expect(screen.queryByText("Final Round!")).toBeNull();
  });

  it("keeps 2× left to right inside the Hebrew badge", () => {
    window.localStorage.setItem("opg:locale", "he");
    render(phone(1));
    expect(screen.getByText("סיבוב אחרון!")).toBeTruthy();
    expect(screen.getByText("2×").getAttribute("dir")).toBe("ltr");
  });
});

describe("the final-round beat on a phone", () => {
  const vibrate = vi.fn<(pattern: VibratePattern) => boolean>(() => true);

  beforeEach(() => {
    vibrate.mockClear();
    Object.defineProperty(navigator, "vibrate", { configurable: true, value: vibrate });
  });

  afterEach(() => {
    Reflect.deleteProperty(navigator, "vibrate");
  });

  it("buzzes once as each doubled round starts", () => {
    const { rerender } = render(phone(null));
    expect(vibrate).not.toHaveBeenCalled();
    rerender(phone(2));
    rerender(phone(2));
    expect(vibrate.mock.calls).toEqual([[[...HAPTIC_PATTERNS.award]]]);
    rerender(phone(1));
    expect(vibrate).toHaveBeenCalledTimes(2);
  });

  it("stays quiet on a phone that joins mid-round, and when the doubled rounds end", () => {
    const { rerender } = render(phone(1));
    rerender(phone(null));
    expect(vibrate).not.toHaveBeenCalled();
  });
});

function tv(engine: FakeSoundEngine, finalRoundsLeft: number | null) {
  return (
    <LocaleProvider>
      <SoundProvider engine={engine}>
        <TvHeader variant="game" gameName="Quip Clash" progress="Round 6 of 6" finalRoundsLeft={finalRoundsLeft} />
      </SoundProvider>
    </LocaleProvider>
  );
}

describe("the final-round beat on the TV", () => {
  it("slams the badge in once as the round starts", () => {
    const engine = new FakeSoundEngine("running");
    const { rerender } = render(tv(engine, null));
    expect(screen.queryByText("Final Round!")).toBeNull();
    rerender(tv(engine, 1));
    rerender(tv(engine, 1));
    expect(screen.getByText("Final Round!")).toBeTruthy();
    expect(engine.plays.map((each) => each.cue)).toEqual(["slam"]);
  });
});
