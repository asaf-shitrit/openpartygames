import { en, he, LocaleProvider } from "@opg/i18n";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { mostLikelyToAwardCopy } from "@opg/game-most-likely-to/award-copy";
import type { GameUi } from "@opg/ui";
import {
  awardCopyFor,
  describableAwards,
  GameIcon,
  gameIconFor,
  gameUiFor,
  LANDING_GAMES,
  preloadGameUi,
  REGISTERED_GAME_IDS,
  registerGame,
  takesWholeRow,
} from "./games";
import { finaleBeats } from "./screens/finale-timeline";
import { REGISTERED_GAMES } from "./screens/fixtures/games";
import { makePlayerView } from "./screens/fixtures/room";

afterEach(cleanup);

describe("gameIconFor", () => {
  it("returns the icon for imposter", () => {
    expect(gameIconFor("imposter")).toBe("mask");
  });

  it("returns the icon for real-or-nah", () => {
    expect(gameIconFor("real-or-nah")).toBe("cards");
  });

  it("returns the icon for most-likely-to", () => {
    expect(gameIconFor("most-likely-to")).toBe("point");
  });

  it("falls back to cards for an unknown id", () => {
    expect(gameIconFor("some-future-game")).toBe("cards");
  });
});

describe("GameIcon", () => {
  it("draws the two pencil games in different colours", () => {
    const sketch = render(<GameIcon id="sketch-phone" size={40} />).container.innerHTML;
    const doodle = render(<GameIcon id="doodle-bluff" size={40} />).container.innerHTML;
    expect(sketch).not.toBe(doodle);
  });

  it("falls back to the plain cards for an unknown game", () => {
    const { container } = render(<GameIcon id="some-future-game" size={40} />);
    expect(container.querySelector("svg")?.dataset.icon).toBe("cards");
  });
});

function wideTiles(count: number): number[] {
  return Array.from({ length: count }, (_, index) => index).filter((index) =>
    takesWholeRow(index, count),
  );
}

describe("takesWholeRow", () => {
  it("is only the last of an odd list of three or more", () => {
    expect([1, 2, 3, 4, 5].map(wideTiles)).toEqual([[], [], [2], [], [4]]);
  });
});

describe("LANDING_GAMES", () => {
  it("has a unique id for every game", () => {
    const ids = LANDING_GAMES.map((game) => game.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("gives every game its own avatar, so no two cards look alike", () => {
    const avatars = LANDING_GAMES.map((game) => game.avatar);
    expect(new Set(avatars).size).toBe(avatars.length);
  });
});

describe("registry", () => {
  const definitions = REGISTERED_GAMES.map(({ definition }) => definition);

  // The Worker's own list is held to these in scripts/game-registry.test.ts: only a test outside
  // both apps may read the two of them.
  it("has the same games as the landing page and the fixtures the tests walk", () => {
    const registered = new Set(REGISTERED_GAME_IDS);
    expect(new Set(LANDING_GAMES.map((game) => game.id))).toEqual(registered);
    expect(new Set(definitions.map((game) => game.id))).toEqual(registered);
  });

  it.each(definitions)("keeps $id landing details in step with its rules", (game) => {
    const landing = LANDING_GAMES.find((entry) => entry.id === game.id);
    expect(landing).toMatchObject({
      name: game.name,
      minPlayers: game.minPlayers,
      maxPlayers: game.maxPlayers,
      minutes: game.minutes,
    });
  });

  it("describes Most Likely To awards", () => {
    expect(
      awardCopyFor(
        "most-likely-to",
        { id: "crowd-reader", playerIds: ["maya"], value: 4 },
        en,
      ),
    ).toEqual({ title: "Crowd reader", detail: "Read the room 4 times" });
  });

  it("describes them in the reader's language", () => {
    expect(
      awardCopyFor(
        "most-likely-to",
        { id: "crowd-reader", playerIds: ["maya"], value: 4 },
        he,
      ),
    ).toEqual({ title: "קריאת קהל", detail: "קריאת החדר הצליחה 4 פעמים" });
  });
});

const stubHostViewSchema = z.object({ secretWord: z.string() });
const stubPlayerViewSchema = z.object({ myWord: z.string() });

const stubUi: GameUi<
  z.infer<typeof stubHostViewSchema>,
  z.infer<typeof stubPlayerViewSchema>,
  { t: "noop" }
> = {
  Host: () => null,
  Phone: (props) => (
    <div data-testid="stage">{JSON.stringify(props.stage)}</div>
  ),
};

type StubScreens = Pick<typeof stubUi, "Host" | "Phone" | "Watch">;
type StubStage = null | { secretWord: string } | { mismatchedFields: boolean };

const PHONE_PROPS = {
  room: makePlayerView(),
  deadline: null,
  timerStartedAt: null,
  clock: { now: () => 0 },
  send: () => {},
} as const;

function stubEntry(loadScreens: () => Promise<StubScreens>) {
  return {
    loadScreens,
    hostViewSchema: stubHostViewSchema,
    playerViewSchema: stubPlayerViewSchema,
  };
}

function renderStubPhone(stage: StubStage) {
  const registered = registerGame(stubEntry(() => Promise.resolve(stubUi)));
  render(
    <LocaleProvider>
      <registered.ui.Phone
        view={{ myWord: "cat" }}
        stage={stage}
        {...PHONE_PROPS}
      />
    </LocaleProvider>,
  );
}

// The screens load behind Suspense, so the real content shows one microtask later:
// findByTestId waits for it, getByTestId would not.
describe("registerGame's stage parsing", () => {
  it("passes null straight through in a shared-screen room", async () => {
    renderStubPhone(null);
    expect((await screen.findByTestId("stage")).textContent).toBe("null");
  });

  it("parses a valid stage with the game's own host view schema", async () => {
    renderStubPhone({ secretWord: "otter" });
    expect((await screen.findByTestId("stage")).textContent).toBe(
      JSON.stringify({ secretWord: "otter" }),
    );
  });

  it("falls back to null instead of crashing on an unparseable stage", async () => {
    renderStubPhone({ mismatchedFields: true });
    expect((await screen.findByTestId("stage")).textContent).toBe("null");
  });
});

describe("registerGame's Watch", () => {
  function renderWatch(screens: StubScreens, view: { secretWord: string } | { wrong: number }) {
    const { Watch } = registerGame(stubEntry(() => Promise.resolve(screens))).ui;
    if (Watch === undefined) throw new Error("the registry gave no Watch");
    const { room, deadline, timerStartedAt, clock } = PHONE_PROPS;
    return render(
      <LocaleProvider>
        <Watch view={view} room={room} deadline={deadline} timerStartedAt={timerStartedAt} clock={clock} />
      </LocaleProvider>,
    );
  }
  const watching: StubScreens = { ...stubUi, Watch: ({ view }) => <div data-testid="watch">{view.secretWord}</div> };

  it("hands the game its own parsed host view", async () => {
    renderWatch(watching, { secretWord: "otter" });
    expect((await screen.findByTestId("watch")).textContent).toBe("otter");
  });

  it("says the game is updating when the view does not parse", () => {
    renderWatch(watching, { wrong: 1 });
    expect(screen.getByText(/Updating the game/)).toBeTruthy();
  });

  it("shows nothing for a game that has none", async () => {
    const { container } = renderWatch(stubUi, { secretWord: "otter" });
    await waitFor(() => expect(container.textContent).toBe(""));
  });
});

/** Renders the stub phone with screens that arrive only when `arrive` is called. */
function renderPendingPhone(view: Record<string, string | number> = { myWord: "cat" }) {
  let arrive: (() => void) | undefined;
  const registered = registerGame(
    stubEntry(
      () =>
        new Promise<StubScreens>((resolve) => {
          arrive = () => resolve(stubUi);
        }),
    ),
  );
  render(
    <LocaleProvider>
      <registered.ui.Phone view={view} stage={null} {...PHONE_PROPS} />
    </LocaleProvider>,
  );
  return () => arrive?.();
}

describe("registerGame's lazy screens", () => {
  afterEach(() => window.localStorage.removeItem("opg:locale"));

  it("shows a message, not a blank screen, until the screens arrive", async () => {
    const arrive = renderPendingPhone();
    expect(screen.queryByTestId("stage")).toBeNull();
    expect(document.body.textContent).toBe(en.status.gameUpdating);
    arrive();
    expect(await screen.findByTestId("stage")).toBeTruthy();
  });

  it("says it in the player's language", () => {
    window.localStorage.setItem("opg:locale", "he");
    renderPendingPhone();
    expect(document.body.textContent).toBe(he.status.gameUpdating);
  });

  it("says the same when a view arrives that this build cannot read", () => {
    window.localStorage.setItem("opg:locale", "he");
    renderPendingPhone({ notMyWord: 1 });
    expect(document.body.textContent).toBe(he.status.gameUpdating);
  });

  it("loads a game's screens once, however often preload is called", async () => {
    const loadScreens = vi.fn<() => Promise<StubScreens>>(() => Promise.resolve(stubUi));
    const registered = registerGame(stubEntry(loadScreens));
    await Promise.all([registered.preload(), registered.preload()]);
    await registered.preload();
    expect(loadScreens).toHaveBeenCalledTimes(1);
  });

  it("does nothing for a game id it does not know", async () => {
    await expect(preloadGameUi("some-future-game")).resolves.toBeUndefined();
  });
});

// The finale stages one beat per describable award, and every device (the TV and each
// phone) counts them itself. That count must not depend on whether this device has
// downloaded the game's screens yet, or the crown lands at a different moment per device.
function crownAt(awardCount: number): number | undefined {
  const beats = finaleBeats({
    awardCount,
    rankedCount: 3,
  });
  return beats.find((beat) => beat.id === "crown")?.atMs;
}

describe("the finale does not depend on a game's screens having loaded", () => {
  const AWARDS = [
    { id: "crowd-reader", playerIds: ["maya"], value: 4 },
    { id: "no-such-award", playerIds: ["maya"], value: 1 },
  ];

  async function pendingAndLoaded() {
    const pending = registerGame({
      ...stubEntry(() => new Promise<StubScreens>(() => {})),
      awardCopy: mostLikelyToAwardCopy,
    });
    const loaded = registerGame({
      ...stubEntry(() => Promise.resolve(stubUi)),
      awardCopy: mostLikelyToAwardCopy,
    });
    await loaded.preload();
    return { pending, loaded };
  }

  type Registered = Awaited<ReturnType<typeof pendingAndLoaded>>["pending"];

  function describable(game: Registered) {
    return AWARDS.filter((award) => Boolean(game.ui.awardCopy?.(award, en)));
  }

  it("answers awardCopy the same before and after the chunk arrives", async () => {
    const { pending, loaded } = await pendingAndLoaded();
    expect(describable(pending)).toEqual(describable(loaded));
    expect(describable(pending)).toHaveLength(1);
  });

  it("stages the crown at the same beat on a device whose chunk is late", async () => {
    const { pending, loaded } = await pendingAndLoaded();
    expect(crownAt(describable(pending).length)).toBe(
      crownAt(describable(loaded).length),
    );
    expect(crownAt(describable(pending).length)).toBe(crownAt(1));
  });

  it.each(REGISTERED_GAME_IDS)(
    "has %s's award copy in the registry before any chunk is asked for",
    (id) => {
      expect(gameUiFor(id)?.awardCopy).toBeTypeOf("function");
    },
  );

  it("counts describable awards synchronously from the real registry", () => {
    expect(describableAwards("most-likely-to", AWARDS, en)).toHaveLength(1);
  });
});
