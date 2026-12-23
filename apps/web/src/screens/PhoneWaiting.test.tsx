import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { LocaleProvider } from "@opg/i18n";
import { imposterPreviews } from "@opg/game-imposter/preview";
import { makeGame, makePlayer, makePlayerView } from "./fixtures/room";
import { PhoneWaiting } from "./PhoneWaiting";

const ME = makePlayer({ id: "p1", name: "Priya", avatar: "blob" });
const SAM = makePlayer({ id: "p2", name: "Sam", avatar: "drop" });
const LEE = makePlayer({
  id: "p3",
  name: "Lee",
  avatar: "cat",
  waitingForNextGame: true,
});

function setup(patch: Parameters<typeof makePlayerView>[0] = {}) {
  render(
    <LocaleProvider>
      <PhoneWaiting
        view={makePlayerView({
          players: [ME, SAM, LEE],
          you: "p1",
          games: [makeGame()],
          game: {
            id: "imposter",
            view: null,
            stage: null,
            canReact: false,
            deadline: null,
            timerStartedAt: null,
          },
          ...patch,
        })}
        clock={{ now: () => 0 }}
      />
    </LocaleProvider>,
  );
}

afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

describe("PhoneWaiting", () => {
  it("names the running game and greets the player", () => {
    setup();
    expect(screen.getByText("Imposter")).toBeTruthy();
    expect(screen.getByText("In progress")).toBeTruthy();
    expect(screen.getByText("You're in, Priya!")).toBeTruthy();
    expect(
      screen.getByText(
        "A game is already running. You'll join when the next one starts.",
      ),
    ).toBeTruthy();
  });

  it("lists the players in the game and marks you if you are one", () => {
    setup();
    expect(screen.getByText("Who's playing (2)")).toBeTruthy();
    expect(screen.getByText("Priya (you)")).toBeTruthy();
    expect(screen.getByText("Sam")).toBeTruthy();
  });

  it("leaves out everyone waiting for the next game", () => {
    setup({ players: [{ ...ME, waitingForNextGame: true }, SAM, LEE] });
    expect(screen.getByText("Who's playing (1)")).toBeTruthy();
    expect(screen.queryByText("Priya (you)")).toBeNull();
    expect(screen.queryByText("Lee")).toBeNull();
  });

  it("marks a dead phone away and leaves it out of the count", () => {
    setup({
      players: [ME, SAM, makePlayer({ id: "p3", name: "Lee", connected: false })],
    });
    expect(screen.getByText("Away")).toBeTruthy();
    expect(screen.getByText("Lee")).toBeTruthy();
    // Two phones are playing; the third is on the screen, not in the number.
    expect(screen.getByText("Who's playing (2)")).toBeTruthy();
  });

  it("falls back to a plain game label with no running game", () => {
    setup({ game: null });
    expect(screen.getByText("Game")).toBeTruthy();
    expect(screen.queryByText("Imposter")).toBeNull();
  });

  it("falls back when the player is not in the room view", () => {
    setup({ you: "ghost" });
    expect(screen.getByText("You're in, player!")).toBeTruthy();
  });

  it("shows neutral waiting copy in a shared-screen room", () => {
    setup({ sharedScreen: true });
    expect(screen.getByText("Hang tight until then.")).toBeTruthy();
  });

  it("shows the same neutral waiting copy with no shared screen", () => {
    setup({ sharedScreen: false });
    expect(screen.getByText("Hang tight until then.")).toBeTruthy();
  });

  it("shows the room code in a no-TV room, the rejoin path for a dead phone", () => {
    setup({ sharedScreen: false });
    expect(screen.getByText("Room BKTZ")).toBeTruthy();
  });

  it("hides the room code in a shared-screen room", () => {
    setup({ sharedScreen: true });
    expect(screen.queryByText("Room BKTZ")).toBeNull();
  });

  it("shows the game's public stage in place of the roster while there is one", async () => {
    const preview = imposterPreviews.find((each) => each.label === "Host: reveal wrong");
    setup({
      game: {
        id: "imposter",
        view: null,
        stage: preview?.view ?? null,
        canReact: true,
        deadline: null,
        timerStartedAt: null,
      },
    });
    expect(await screen.findByText("The votes are in")).toBeTruthy();
    expect(screen.getByText("You're in, Priya!")).toBeTruthy();
    expect(screen.getByText("You'll play in the next game. Here's this one, live.")).toBeTruthy();
    expect(screen.queryByText("Who's playing (3)")).toBeNull();
  });

  it("still greets the player when the running game has no screens here", () => {
    setup({
      game: { id: "no-such-game", view: null, stage: {}, canReact: true, deadline: null, timerStartedAt: null },
    });
    expect(screen.getByText("You're in, Priya!")).toBeTruthy();
  });

  it("renders in Hebrew", () => {
    window.localStorage.setItem("opg:locale", "he");
    setup();
    expect(screen.getByText("נכנסתם, Priya!")).toBeTruthy();
    expect(
      screen.getByText("משחק כבר מתנהל. תצטרפו כשהבא יתחיל."),
    ).toBeTruthy();
    expect(screen.getByText("מי משחק (2)")).toBeTruthy();
    expect(screen.getByText("Priya (אתם)")).toBeTruthy();
  });
});
