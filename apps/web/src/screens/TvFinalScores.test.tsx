// @vitest-environment happy-dom
import type { ReactNode } from "react";
import { LocaleProvider } from "@opg/i18n";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import type { CueId, ServerClock, SoundEngine } from "@opg/ui";
import { SoundProvider } from "@opg/ui";
import {
  animatedProperties,
  restoreMatchMedia,
  spyAnimate,
  stubReducedMotion,
} from "./fixtures/motion";
import { makeHostView, makePlayer, makeRemovedGameResult, makeResult } from "./fixtures/room";
import { TvFinalScores, finaleMusic } from "./TvFinalScores";

/** These screens read their copy from the dictionary, so every render needs a provider. */
function renderLocalized(ui: ReactNode) {
  return render(<LocaleProvider>{ui}</LocaleProvider>);
}

const PRIYA = makePlayer({ id: "p1", name: "Priya", avatar: "drop" });
const SAM = makePlayer({ id: "p2", name: "Sam", avatar: "star", crowns: 1 });
const LEE = makePlayer({ id: "p3", name: "Lee", avatar: "cat" });
const DOV = makePlayer({ id: "p4", name: "Dov", avatar: "toast" });

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  restoreMatchMedia();
});

interface RecordingEngine extends SoundEngine {
  cues: CueId[];
}

function recordingEngine(): RecordingEngine {
  const cues: CueId[] = [];
  return {
    cues,
    status: () => "running",
    subscribe: () => () => undefined,
    unlock() {},
    setMuted() {},
    preload() {},
    play(cue) {
      cues.push(cue);
      return { stop() {} };
    },
    playMusic() {},
    stopAll() {},
  };
}

/** Mounts the ceremony as if `elapsedMs` had passed since `finishedAt`. */
function setup(
  overrides: Parameters<typeof makeResult>[0],
  elapsedMs: number,
  players = [PRIYA, SAM, LEE, DOV],
) {
  const finishedAt = 1_700_000_000_000;
  const engine = recordingEngine();
  let fakeNow = finishedAt + elapsedMs;
  const clock: ServerClock = { now: () => fakeNow };
  const advanceTo = (targetMs: number) => {
    const target = finishedAt + targetMs;
    while (fakeNow < target) {
      const step = Math.min(400, target - fakeNow);
      fakeNow += step;
      act(() => {
        vi.advanceTimersByTime(step);
      });
    }
  };
  const rendered = renderLocalized(
    <SoundProvider engine={engine}>
      <TvFinalScores
        view={makeHostView({
          players,
          lobbyScreen: "results",
          lastResult: makeResult({ finishedAt, ...overrides }),
        })}
        clock={clock}
      />
    </SoundProvider>,
  );
  return { engine, advanceTo, rendered };
}

describe("TvFinalScores, settled (finishedAt 0)", () => {
  it("shows the scoreboard with zero cues", () => {
    const engine = recordingEngine();
    renderLocalized(
      <SoundProvider engine={engine}>
        <TvFinalScores
          view={makeHostView({
            players: [PRIYA, SAM, LEE],
            lastResult: makeResult({
              finishedAt: 0,
              scores: { p1: 10, p2: 30, p3: 5 },
              winnerIds: ["p2"],
            }),
          })}
        />
      </SoundProvider>,
    );
    expect(screen.getAllByText("Sam wins the crown!").length).toBeGreaterThan(
      0,
    );
    expect(screen.getByText("30")).toBeTruthy();
    expect(engine.cues).toEqual([]);
  });
});

describe("TvFinalScores, ceremony from the start", () => {
  it("plays the awards, then the crown, in order with no early crown", () => {
    vi.useFakeTimers();
    const { engine, advanceTo } = setup(
      {
        scores: { p1: 10, p2: 30, p3: 20, p4: 5 },
        winnerIds: ["p2"],
        awards: [{ id: "word-thief", playerIds: ["p4"], value: 2 }],
      },
      0,
    );

    expect(screen.queryByText("Word thief")).toBeNull();
    expect(screen.queryByText("Sam wins the crown!")).toBeNull();

    advanceTo(2100);
    expect(screen.getByText("Word thief")).toBeTruthy();

    advanceTo(5100);
    expect(screen.getByText("And the crown goes to…")).toBeTruthy();
    expect(screen.queryByText("Sam wins the crown!")).toBeNull();

    advanceTo(13100);
    expect(screen.getAllByText("Sam wins the crown!").length).toBeGreaterThan(
      0,
    );

    expect(engine.cues).toEqual([
      "whoosh",
      "tape",
      "drumroll",
      "pop",
      "pop",
      "fanfare",
    ]);
  });

  it("plays no tape cue for an award its game cannot describe", () => {
    vi.useFakeTimers();
    const { engine, advanceTo } = setup(
      {
        awards: [
          { id: "word-thief", playerIds: ["p1"], value: 2 },
          { id: "not-a-real-award", playerIds: ["p1"], value: 1 },
        ],
      },
      0,
    );

    advanceTo(12_000);

    expect(engine.cues.filter((cue) => cue === "tape")).toHaveLength(1);
  });

  it("plays no rank cues when everyone ties for the lead", () => {
    vi.useFakeTimers();
    const { engine, advanceTo } = setup(
      { scores: { p1: 10, p2: 10, p3: 10 }, winnerIds: ["p1", "p2", "p3"] },
      0,
      [PRIYA, SAM, LEE],
    );

    advanceTo(20_000);

    expect(engine.cues.filter((cue) => cue === "pop")).toHaveLength(0);
    expect(engine.cues).toContain("fanfare");
  });
});

describe("TvFinalScores, mounted late", () => {
  it("shows the settled scoreboard with no cues", () => {
    vi.useFakeTimers();
    const { engine } = setup(
      {
        scores: { p1: 10, p2: 30, p3: 20, p4: 5 },
        winnerIds: ["p2"],
      },
      30_000,
    );
    expect(screen.getAllByText("Sam wins the crown!").length).toBeGreaterThan(
      0,
    );
    expect(engine.cues).toEqual([]);
  });

  it("states the crown winner for screen readers", () => {
    vi.useFakeTimers();
    setup({ scores: { p1: 10, p2: 30 }, winnerIds: ["p2"] }, 30_000, [
      PRIYA,
      SAM,
    ]);
    expect(screen.getByRole("status").textContent).toBe(
      "The crown is decided. Sam wins the crown!",
    );
  });

  it("renders the ranked list without any ceremony elements", () => {
    vi.useFakeTimers();
    setup(
      {
        scores: { p1: 10, p2: 30, p3: 20, p4: 5 },
        winnerIds: ["p2"],
        awards: [{ id: "word-thief", playerIds: ["p4"], value: 2 }],
      },
      30_000,
    );
    expect(screen.getAllByText("Final scores").length).toBeGreaterThan(0);
    expect(screen.getByText("30")).toBeTruthy();
    expect(screen.queryByText("That's a wrap!")).toBeNull();
    expect(screen.queryByText("And the crown goes to…")).toBeNull();
    expect(screen.queryByText("3rd place")).toBeNull();
    expect(screen.queryByText("2nd place")).toBeNull();
  });
});

describe("TvFinalScores, not completed", () => {
  it("shows Game over with no crown copy", () => {
    renderLocalized(
      <TvFinalScores
        view={makeHostView({
          players: [PRIYA, SAM],
          lastResult: makeResult({
            completed: false,
            finishedAt: 1_700_000_000_000,
            scores: { p1: 10, p2: 4 },
            winnerIds: [],
          }),
        })}
      />,
    );
    expect(screen.getAllByText("Game over").length).toBeGreaterThan(0);
    expect(screen.queryByText(/wins the crown/)).toBeNull();
    expect(screen.queryByText(/share the crown/)).toBeNull();
  });

  it("plays no ceremony cues for a game that ended early", () => {
    vi.useFakeTimers();
    const { engine, advanceTo } = setup(
      {
        completed: false,
        scores: { p1: 10, p2: 4 },
        winnerIds: [],
        awards: [],
      },
      0,
    );

    advanceTo(20_000);

    expect(engine.cues).toEqual([]);
    expect(screen.getAllByText("Game over").length).toBeGreaterThan(0);
  });
});

describe("TvFinalScores, a game that was taken down", () => {
  it("says so, with no scoreboard, and who picks next", () => {
    renderLocalized(
      <TvFinalScores
        view={makeHostView({
          players: [PRIYA, SAM],
          lastResult: makeRemovedGameResult(),
        })}
      />,
    );
    expect(screen.getByText("That game is gone")).toBeTruthy();
    expect(screen.queryByText("Game over")).toBeNull();
    expect(screen.queryByText("Final scores")).toBeNull();
    expect(screen.getByText("Priya")).toBeTruthy();
    expect(screen.getByText("picks the next game from their phone")).toBeTruthy();
  });
});

describe("TvFinalScores, footer", () => {
  it("names the VIP", () => {
    renderLocalized(
      <TvFinalScores
        view={makeHostView({
          players: [PRIYA, SAM],
          vipId: "p2",
          lastResult: makeResult({
            finishedAt: 0,
            scores: { p1: 10, p2: 4 },
            winnerIds: ["p1"],
          }),
        })}
      />,
    );
    expect(screen.getAllByText("Sam").length).toBeGreaterThan(0);
    expect(
      screen.getByText("picks the next game from their phone"),
    ).toBeTruthy();
  });
});

describe("TvFinalScores, the winner card", () => {
  it("puts the winner's points under the headline", () => {
    renderLocalized(
      <TvFinalScores
        view={makeHostView({
          players: [PRIYA, SAM, LEE],
          lastResult: makeResult({
            finishedAt: 0,
            scores: { p1: 10, p2: 6500, p3: 5 },
            winnerIds: ["p2"],
          }),
        })}
      />,
    );
    expect(screen.getByText("6,500 points")).toBeTruthy();
  });

  it.each([1, 2, 3, 4, 6, 8])("gives each of %i winners a face with a crown on it", (count) => {
    const winners = EIGHT.slice(0, count);
    const { container } = renderLocalized(
      <TvFinalScores
        view={makeHostView({
          players: winners,
          lastResult: makeResult({
            finishedAt: 0,
            scores: Object.fromEntries(winners.map((player) => [player.id, 10])),
            winnerIds: winners.map((player) => player.id),
          }),
        })}
      />,
    );
    // Only the big crowns have balls on their points: three to a crown.
    expect(container.querySelectorAll('svg[viewBox="0 0 40 34"] circle')).toHaveLength(count * 3);
  });
});

describe("TvFinalScores, ties", () => {
  it("names every winner when the game ends in a tie", () => {
    renderLocalized(
      <TvFinalScores
        view={makeHostView({
          players: [PRIYA, SAM, LEE],
          lastResult: makeResult({
            finishedAt: 0,
            scores: { p1: 20, p2: 20, p3: 5 },
            winnerIds: ["p1", "p2"],
          }),
        })}
      />,
    );
    expect(
      screen.getAllByText("Priya and Sam share the crown!").length,
    ).toBeGreaterThan(0);
  });
});

/** Eight players who all scored the same, so all eight share the crown and every award. */
const EIGHT = ["Ava", "Ben", "Cy", "Dee", "Eli", "Fay", "Gil", "Hal"].map((name, index) =>
  makePlayer({ id: `p${index + 1}`, name, avatar: "star" }),
);
const EIGHT_IDS = EIGHT.map((player) => player.id);
const EIGHT_NAMES = "Ava, Ben, Cy, Dee, Eli, Fay, Gil and Hal";

function setupAllTied(elapsedMs: number) {
  return setup(
    {
      gameId: "sketch-phone",
      scores: Object.fromEntries(EIGHT_IDS.map((id) => [id, 300])),
      winnerIds: EIGHT_IDS,
      awards: [{ id: "favourite", playerIds: EIGHT_IDS, value: 3 }],
    },
    elapsedMs,
    EIGHT,
  );
}

// Issue #197: eight names in the headline and in every award row pushed the scoreboard off the
// bottom of the stage, so a big tie is counted on screen and named by the scoreboard instead.
describe("TvFinalScores, everyone ties", () => {
  it("counts the tie in the settled headline instead of naming all eight", () => {
    vi.useFakeTimers();
    setupAllTied(30_000);
    expect(screen.getByText("8-way tie for the crown!")).toBeTruthy();
    expect(screen.queryByText(`${EIGHT_NAMES} share the crown!`)).toBeNull();
  });

  it("counts the tie at the crown beat too", () => {
    vi.useFakeTimers();
    // One award: crown-intro at 5000ms, the crown 8000ms after it, settle 3000ms later.
    setupAllTied(13_200);
    // Still the ceremony: the settled scoreboard, with its scores, has not come in yet.
    expect(screen.queryByText("300")).toBeNull();
    expect(screen.getByText("8-way tie for the crown!")).toBeTruthy();
  });

  it("still reads every winner's name to a screen reader", () => {
    vi.useFakeTimers();
    setupAllTied(30_000);
    expect(screen.getByRole("status").textContent).toBe(
      `The crown is decided. ${EIGHT_NAMES} share the crown!`,
    );
  });

  it("shows an award eight players share as their faces, not a list of names", () => {
    vi.useFakeTimers();
    setupAllTied(30_000);
    expect(screen.queryByText(EIGHT_NAMES)).toBeNull();
    // Their faces: once in the banner, once in the chip, once on the scoreboard, all labelled.
    expect(screen.getAllByRole("img", { name: "Hal" }).length).toBeGreaterThanOrEqual(2);
  });

  it("still names a two-way tie for an award", () => {
    vi.useFakeTimers();
    setup(
      {
        gameId: "sketch-phone",
        scores: { p1: 30, p2: 20, p3: 10 },
        winnerIds: ["p1"],
        awards: [{ id: "favourite", playerIds: ["p2", "p3"], value: 3 }],
      },
      30_000,
      [PRIYA, SAM, LEE],
    );
    expect(screen.getByText("Sam and Lee")).toBeTruthy();
  });
});

describe("TvFinalScores, waiting", () => {
  it("waits when there is no result yet", () => {
    renderLocalized(<TvFinalScores view={makeHostView({ lastResult: null })} />);
    expect(screen.getByText("Waiting for final scores")).toBeTruthy();
  });
});

describe("TvFinalScores, in Hebrew", () => {
  afterEach(() => {
    window.localStorage.removeItem("opg:locale");
  });

  it("waits in Hebrew when there is no result yet", () => {
    window.localStorage.setItem("opg:locale", "he");
    renderLocalized(<TvFinalScores view={makeHostView({ lastResult: null })} />);
    expect(screen.getByText("מחכים לניקוד הסופי")).toBeTruthy();
  });
});

const ONE_AWARD = {
  scores: { p1: 10, p2: 30, p3: 20, p4: 5 },
  winnerIds: ["p2"],
  awards: [{ id: "word-thief", playerIds: ["p4"], value: 2 }],
};

/** Plays the ceremony to `untilMs` in 100ms steps; each cue is logged with the step it landed on. */
function runCeremony(reduced: boolean, untilMs = 16_000) {
  stubReducedMotion(reduced);
  const animate = spyAnimate();
  vi.useFakeTimers();
  const { engine, advanceTo, rendered } = setup(ONE_AWARD, 0);
  const timeline: string[] = [];
  for (let ms = 0; ms <= untilMs; ms += 100) {
    advanceTo(ms);
    for (const cue of engine.cues.slice(timeline.length)) {
      timeline.push(`${cue}@${ms}`);
    }
  }
  return { timeline, animate, container: rendered.container };
}

describe("TvFinalScores, reduced motion", () => {
  it("keeps every beat on the same clock as the full-motion ceremony", () => {
    const motion = runCeremony(false).timeline;
    cleanup();
    vi.useRealTimers();
    const reduced = runCeremony(true).timeline;
    // Each beat's atMs (2000, 5000, 8000, 10000, 13000), seen on the next 100ms step.
    expect(reduced).toEqual([
      "whoosh@0",
      "tape@2100",
      "drumroll@5100",
      "pop@8100",
      "pop@10100",
      "fanfare@13100",
    ]);
    expect(reduced).toEqual(motion);
  });

  it("fades every entrance in instead of sliding, scaling or slamming it", () => {
    const { animate } = runCeremony(true);
    expect(animate).toHaveBeenCalled();
    expect(animatedProperties(animate)).toEqual(["opacity"]);
  });

  it("moves things on the stage when nobody asked for less motion", () => {
    const { animate } = runCeremony(false);
    expect(animatedProperties(animate)).toEqual(
      expect.arrayContaining(["rotate", "scale", "translate"]),
    );
  });

  it("swaps the crown's confetti for a sticker burst", () => {
    const { container } = runCeremony(true, 13_300);
    expect(screen.getAllByText("Sam wins the crown!").length).toBeGreaterThan(0);
    expect(container.querySelector("canvas")).toBeNull();
    expect(container.querySelectorAll(".opg-fx-sticker")).toHaveLength(10);
  });
});

function status(): string | null {
  return screen.getByRole("status").textContent;
}

describe("TvFinalScores, screen reader", () => {
  it("announces each award as it stamps in, then the crown", () => {
    vi.useFakeTimers();
    const { advanceTo } = setup(
      {
        ...ONE_AWARD,
        awards: [
          { id: "word-thief", playerIds: ["p4"], value: 2 },
          { id: "sharpest-eye", playerIds: ["p1", "p3"], value: 3 },
        ],
      },
      0,
    );
    expect(status()).toBe("");

    advanceTo(2100);
    expect(status()).toBe("Word thief goes to Dov.");

    advanceTo(5100);
    expect(status()).toBe("Sharpest eye goes to Priya and Lee.");

    advanceTo(16_100);
    expect(status()).toBe("The crown is decided. Sam wins the crown!");
  });

  it("keeps the announcement polite, so it never cuts the room's reader off", () => {
    vi.useFakeTimers();
    setup(ONE_AWARD, 0);
    expect(screen.getByRole("status").getAttribute("aria-live")).toBe("polite");
  });
});

describe("finaleMusic", () => {
  it("stays quiet during the ceremony and brings the lobby loop back after", () => {
    const result = makeResult();
    expect(finaleMusic({ ...result, completed: true }, false)).toBeNull();
    expect(finaleMusic({ ...result, completed: true }, true)).toBe("lobby");
    expect(finaleMusic({ ...result, completed: false }, false)).toBe("lobby");
    expect(finaleMusic(null, false)).toBe("lobby");
  });
});
