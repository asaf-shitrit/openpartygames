import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SoundProvider } from "@opg/ui";
import { LocaleProvider } from "@opg/i18n";
import type { CueHandle, CueId, SoundEngine, SoundStatus } from "@opg/ui";
import {
  animatedProperties,
  restoreMatchMedia,
  spyAnimate,
  stubReducedMotion,
} from "./fixtures/motion";
import { makeHostView, makePlayer } from "./fixtures/room";
import { TvLobby } from "./TvLobby";

class FakeEngine implements SoundEngine {
  readonly cues: CueId[] = [];

  status(): SoundStatus {
    return "running";
  }

  subscribe(): () => void {
    return () => {
      /* status never changes */
    };
  }

  unlock(): void {
    /* nothing to resume */
  }

  setMuted(): void {
    /* nothing to mute */
  }

  preload(): void {
    /* no samples */
  }

  play(cue: CueId): CueHandle {
    this.cues.push(cue);
    return {
      stop() {
        /* nothing is playing */
      },
    };
  }

  playMusic(): void {
    /* nothing to play */
  }

  stopAll(): void {
    /* nothing is playing */
  }
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  restoreMatchMedia();
});

describe("TvLobby", () => {
  it("shows the room code and a QR code svg", async () => {
    const { container } = render(
      <LocaleProvider>
        <TvLobby
          view={makeHostView({
            players: [makePlayer({ id: "p1", name: "Priya", isVip: true })],
          })}
        />
      </LocaleProvider>,
    );
    expect(screen.getByText("BKTZ")).toBeTruthy();
    expect(screen.getByText("1 of 8 players")).toBeTruthy();
    // The QR library loads on demand, so the svg arrives a tick after the rest of the lobby.
    await waitFor(() => expect(container.querySelector(".opg-qr")).not.toBeNull());
    const qrTitle = container.querySelector("svg.opg-qr title");
    expect(qrTitle?.textContent).toContain("/BKTZ");
  });

  it("tells the VIP by name to pick a game once one can start", () => {
    render(
      <LocaleProvider>
        <TvLobby
          view={makeHostView({
            players: [
              makePlayer({ id: "p1", name: "Priya", isVip: true }),
              makePlayer({ id: "p2", name: "Sam" }),
              makePlayer({ id: "p3", name: "Lee" }),
            ],
            vipId: "p1",
          })}
        />
      </LocaleProvider>,
    );
    expect(screen.getByText(", pick a game on your phone!")).toBeTruthy();
    expect(screen.getAllByText("Open seat").length).toBe(5);
  });

  it("lets a one-word name at the length limit break inside its tile", () => {
    // happy-dom lays nothing out, so this holds the style that keeps "MMMMMMMMMMMM" inside a
    // ~210px tile of an eight-seat lobby; e2e/layout measures the real width (issue #196).
    render(
      <LocaleProvider>
        <TvLobby
          view={makeHostView({
            players: [makePlayer({ id: "p1", name: "MMMMMMMMMMMM", isVip: true })],
          })}
        />
      </LocaleProvider>,
    );
    const tileName = screen
      .getAllByText("MMMMMMMMMMMM")
      .find((el) => el.closest(".opg-marker") === null);
    expect(tileName?.style.overflowWrap).toBe("anywhere");
    expect(tileName?.style.maxWidth).toBe("100%");
  });

  it("counts the phones still needed before any game can start", () => {
    const priya = makePlayer({ id: "p1", name: "Priya", isVip: true });
    const sam = makePlayer({ id: "p2", name: "Sam" });
    const { rerender } = render(
      <LocaleProvider>
        <TvLobby view={makeHostView({ players: [priya], vipId: "p1" })} />
      </LocaleProvider>,
    );
    expect(screen.getByText("2 more phones and you can play!")).toBeTruthy();
    rerender(
      <LocaleProvider>
        <TvLobby view={makeHostView({ players: [priya, sam], vipId: "p1" })} />
      </LocaleProvider>,
    );
    expect(screen.getByText("1 more phone and you can play!")).toBeTruthy();
    expect(screen.queryByText(", pick a game on your phone!")).toBeNull();
  });

  it("copies the invite link so the host can send it to friends", async () => {
    const user = userEvent.setup();
    const writeText = vi
      .spyOn(navigator.clipboard, "writeText")
      .mockResolvedValue(undefined);
    render(
      <LocaleProvider>
        <TvLobby view={makeHostView({ players: [], vipId: null })} />
      </LocaleProvider>,
    );
    await user.click(screen.getByRole("button", { name: "Copy link" }));
    expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/BKTZ`);
    expect(await screen.findByRole("button", { name: "Link copied" })).toBeTruthy();
  });

  it("keeps offering the link when the clipboard is blocked", async () => {
    const user = userEvent.setup();
    vi.spyOn(navigator.clipboard, "writeText").mockRejectedValue(new Error("blocked"));
    render(
      <LocaleProvider>
        <TvLobby view={makeHostView({ players: [], vipId: null })} />
      </LocaleProvider>,
    );
    await user.click(screen.getByRole("button", { name: "Copy link" }));
    expect(screen.getByRole("button", { name: "Copy link" })).toBeTruthy();
  });

  it("waits for the first player when nobody has joined", () => {
    render(
      <LocaleProvider>
        <TvLobby view={makeHostView({ players: [], vipId: null })} />
      </LocaleProvider>,
    );
    expect(
      screen.getByText("Waiting for players. Games need 3 phones or more."),
    ).toBeTruthy();
  });

  it("tells players to open the address this screen is served from", () => {
    render(
      <LocaleProvider>
        <TvLobby view={makeHostView({ players: [], vipId: null })} />
      </LocaleProvider>,
    );
    expect(screen.getByText(window.location.host)).toBeTruthy();
    expect(screen.queryByText("openpartygames.org")).toBeNull();
  });

  it("shows the Show on TV chip in the header and opens the guide", async () => {
    const user = userEvent.setup();
    render(
      <LocaleProvider>
        <TvLobby view={makeHostView()} />
      </LocaleProvider>,
    );
    await user.click(screen.getByRole("button", { name: "Show on TV" }));
    expect(
      screen.getByRole("dialog", { name: "Show this on your TV" }),
    ).toBeTruthy();
  });

  it("plays no pop on the first mount, even with players already seated", () => {
    const engine = new FakeEngine();
    render(
      <LocaleProvider>
        <SoundProvider engine={engine}>
          <TvLobby
            view={makeHostView({ players: [makePlayer({ id: "p1" })] })}
          />
        </SoundProvider>
      </LocaleProvider>,
    );
    expect(engine.cues).toEqual([]);
  });

  it("pops a seat once a new player arrives", () => {
    const engine = new FakeEngine();
    const { rerender } = render(
      <LocaleProvider>
        <SoundProvider engine={engine}>
          <TvLobby
            view={makeHostView({ players: [makePlayer({ id: "p1" })] })}
          />
        </SoundProvider>
      </LocaleProvider>,
    );
    rerender(
      <LocaleProvider>
        <SoundProvider engine={engine}>
          <TvLobby
            view={makeHostView({
              players: [
                makePlayer({ id: "p1" }),
                makePlayer({ id: "p2", name: "Sam" }),
              ],
            })}
          />
        </SoundProvider>
      </LocaleProvider>,
    );
    expect(engine.cues).toEqual(["pop"]);
  });
});

/** Seats Priya, then Sam arrives: the one seat pop the lobby plays. */
function seatSecondPlayer(reduced: boolean) {
  stubReducedMotion(reduced);
  const animate = spyAnimate();
  const engine = new FakeEngine();
  const lobby = (players: ReturnType<typeof makePlayer>[]) => (
    <LocaleProvider>
      <SoundProvider engine={engine}>
        <TvLobby view={makeHostView({ players })} />
      </SoundProvider>
    </LocaleProvider>
  );
  const { rerender } = render(lobby([makePlayer({ id: "p1" })]));
  const cuesBeforeArrival = [...engine.cues];
  rerender(
    lobby([makePlayer({ id: "p1" }), makePlayer({ id: "p2", name: "Sam" })]),
  );
  return { animate, cuesBeforeArrival, cues: engine.cues };
}

describe("TvLobby, reduced motion", () => {
  it("still pops on the arrival itself, and only then", () => {
    const { cuesBeforeArrival, cues } = seatSecondPlayer(true);
    expect(cuesBeforeArrival).toEqual([]);
    expect(cues).toEqual(["pop"]);
  });

  it("fades the new seat in instead of scaling it", () => {
    const { animate } = seatSecondPlayer(true);
    expect(animate).toHaveBeenCalledTimes(1);
    expect(animatedProperties(animate)).toEqual(["opacity"]);
    expect(screen.getByText("Sam")).toBeTruthy();
  });

  it("scales the new seat in when nobody asked for less motion", () => {
    const { animate } = seatSecondPlayer(false);
    expect(animatedProperties(animate)).toEqual(["scale"]);
  });
});
