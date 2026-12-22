// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ServerClock } from "@opg/ui";
import { LocaleProvider } from "@opg/i18n";
import type { MltAction, MltHostView, MltPlayerView } from "../state";
import { mltPhaseSchema } from "../state";
import { Phone } from "./Phone";
import { mostLikelyToPreviews } from "./preview";

afterEach(() => {
  cleanup();
  Reflect.deleteProperty(navigator, "vibrate");
});

function stubVibrate() {
  const vibrate = vi.fn<(pattern: number | number[]) => boolean>(() => true);
  Object.defineProperty(navigator, "vibrate", {
    configurable: true,
    value: vibrate,
  });
  return vibrate;
}

function findPreview(label: string) {
  const preview = mostLikelyToPreviews.find(
    (candidate) => candidate.label === label,
  );
  if (preview === undefined) throw new Error(`no preview labelled ${label}`);
  return preview;
}

function isPlayerView(
  view: MltHostView | MltPlayerView,
): view is MltPlayerView {
  return "myVote" in view;
}

function playerSample(label: string) {
  const preview = findPreview(label);
  const room = preview.room;
  const view = preview.view;
  if (!isPlayerView(view)) throw new Error(`${label} is not a player view`);
  if (room.role !== "player") throw new Error(`${label} is not a player room`);
  return { view, room };
}

function renderPhone(
  label: string,
  send: (action: MltAction) => void,
  stage: MltHostView | null = null,
) {
  const { view, room } = playerSample(label);
  const clock: ServerClock = { now: () => room.serverNow };
  return render(
    <LocaleProvider>
      <Phone
        view={view}
        room={room}
        deadline={room.game?.deadline ?? null}
        timerStartedAt={room.game?.timerStartedAt ?? null}
        clock={clock}
        send={send}
        stage={stage}
      />
    </LocaleProvider>,
  );
}

function mockSend() {
  return vi.fn<(action: MltAction) => void>();
}

function submitButton(name: string): HTMLElement {
  return screen.getByRole("button", { name });
}

describe("voting", () => {
  it("sends the picked player when the vote is locked in", async () => {
    const send = mockSend();
    renderPhone("Phone: Dov vote selecting", send);
    await userEvent.click(submitButton("Priya's avatar Priya"));
    expect(screen.getByText("Your pick")).toBeTruthy();
    await userEvent.click(submitButton("Lock in vote"));
    expect(send).toHaveBeenCalledWith({ type: "vote", target: "priya" });
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("disables Lock in vote before a pick", () => {
    renderPhone("Phone: Dov vote selecting", mockSend());
    const button = submitButton("Lock in vote");
    expect(button.hasAttribute("disabled")).toBe(true);
  });

  it("labels the viewer's own row You", () => {
    renderPhone("Phone: Dov vote selecting", mockSend());
    expect(screen.getByText("Dov (You)")).toBeTruthy();
    expect(screen.getByText("Maya")).toBeTruthy();
  });

  it("sends the vote only once when Lock in vote is tapped twice", async () => {
    const send = mockSend();
    renderPhone("Phone: Dov vote selecting", send);
    await userEvent.click(submitButton("Priya's avatar Priya"));
    await userEvent.click(submitButton("Lock in vote"));
    await userEvent.click(submitButton("Lock in vote"));
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("shows the locked card with the pick and the vote count", () => {
    renderPhone("Phone: Dov vote locked in", mockSend());
    expect(screen.getByText("Vote locked in")).toBeTruthy();
    expect(screen.getByText("You picked Priya.")).toBeTruthy();
    expect(screen.getByText("4 of 6 voted")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Lock in vote" })).toBeNull();
  });

  it("shows yourself when the locked pick is the viewer", () => {
    const { view, room } = playerSample("Phone: Dov vote locked in");
    const selfView = { ...view, myVote: room.you };
    const clock: ServerClock = { now: () => room.serverNow };
    render(
      <LocaleProvider>
        <Phone
          view={selfView}
          room={room}
          deadline={room.game?.deadline ?? null}
          timerStartedAt={room.game?.timerStartedAt ?? null}
          clock={clock}
          send={mockSend()}
        stage={null}
        />
      </LocaleProvider>,
    );
    expect(screen.getByText("You picked yourself.")).toBeTruthy();
  });

  it("buzzes locked the moment the server view reports the vote is in", () => {
    const selecting = playerSample("Phone: Dov vote selecting");
    const locked = playerSample("Phone: Dov vote locked in");
    const clock: ServerClock = { now: () => selecting.room.serverNow };
    const lockVibrate = stubVibrate();
    const { rerender } = render(
      <LocaleProvider>
        <Phone
          view={selecting.view}
          room={selecting.room}
          deadline={null}
          timerStartedAt={null}
          clock={clock}
          send={mockSend()}
        stage={null}
        />
      </LocaleProvider>,
    );
    expect(lockVibrate).not.toHaveBeenCalled();

    rerender(
      <LocaleProvider>
        <Phone
          view={locked.view}
          room={locked.room}
          deadline={null}
          timerStartedAt={null}
          clock={clock}
          send={mockSend()}
        stage={null}
        />
      </LocaleProvider>,
    );
    expect(lockVibrate).toHaveBeenCalledWith([25, 40, 25]);
    cleanup();

    const reconnectVibrate = stubVibrate();
    renderPhone("Phone: Dov vote locked in", mockSend());
    expect(reconnectVibrate).not.toHaveBeenCalled();
  });

  it("lets a player vote again after a kick clears their locked vote", async () => {
    const selecting = playerSample("Phone: Dov vote selecting");
    const locked = playerSample("Phone: Dov vote locked in");
    const clock: ServerClock = { now: () => selecting.room.serverNow };
    const send = mockSend();
    const phoneFor = (view: MltPlayerView) => (
      <LocaleProvider>
        <Phone
          view={view}
          room={selecting.room}
          deadline={null}
          timerStartedAt={null}
          clock={clock}
          send={send}
        stage={null}
        />
      </LocaleProvider>
    );
    const { rerender } = render(phoneFor(selecting.view));
    await userEvent.click(submitButton("Priya's avatar Priya"));
    await userEvent.click(submitButton("Lock in vote"));
    rerender(phoneFor(locked.view));
    expect(screen.getByText("Vote locked in")).toBeTruthy();

    // Priya was kicked, so the server dropped Dov's vote and sent a fresh ballot.
    rerender(
      phoneFor({
        ...selecting.view,
        voteCandidates: selecting.view.voteCandidates.filter(
          (id) => id !== "priya",
        ),
      }),
    );
    expect(screen.queryByText("Vote locked in")).toBeNull();
    await userEvent.click(submitButton("Maya's avatar Maya"));
    await userEvent.click(submitButton("Lock in vote"));
    expect(send).toHaveBeenLastCalledWith({ type: "vote", target: "maya" });
  });

  it("lets a player lock again when their vote was dropped for a kicked target", async () => {
    const selecting = playerSample("Phone: Dov vote selecting");
    const clock: ServerClock = { now: () => selecting.room.serverNow };
    const send = mockSend();
    const { rerender } = render(
      <LocaleProvider>
        <Phone
          view={selecting.view}
          room={selecting.room}
          deadline={null}
          timerStartedAt={null}
          clock={clock}
          send={send}
        stage={null}
        />
      </LocaleProvider>,
    );
    await userEvent.click(submitButton("Leo's avatar Leo"));
    await userEvent.click(submitButton("Lock in vote"));
    expect(send).toHaveBeenCalledWith({ type: "vote", target: "leo" });

    // Leo was kicked before the vote landed, so the server never recorded it:
    // myVote stays null and the roster shrinks.
    const withoutLeo: MltPlayerView = {
      ...selecting.view,
      voteCandidates: selecting.view.voteCandidates.filter((id) => id !== "leo"),
      playerCount: selecting.view.playerCount - 1,
    };
    rerender(
      <LocaleProvider>
        <Phone
          view={withoutLeo}
          room={selecting.room}
          deadline={null}
          timerStartedAt={null}
          clock={clock}
          send={send}
        stage={null}
        />
      </LocaleProvider>,
    );
    await userEvent.click(submitButton("Maya's avatar Maya"));
    await userEvent.click(submitButton("Lock in vote"));
    expect(send).toHaveBeenLastCalledWith({ type: "vote", target: "maya" });
  });

  it("resets the vote form when a new round starts", async () => {
    const selecting = playerSample("Phone: Dov vote selecting");
    const clock: ServerClock = { now: () => selecting.room.serverNow };
    const send = mockSend();
    const { rerender } = render(
      <LocaleProvider>
        <Phone
          view={selecting.view}
          room={selecting.room}
          deadline={null}
          timerStartedAt={null}
          clock={clock}
          send={send}
        stage={null}
        />
      </LocaleProvider>,
    );
    await userEvent.click(submitButton("Maya's avatar Maya"));
    expect(screen.getByText("Your pick")).toBeTruthy();

    const nextRound = { ...selecting.view, roundNumber: selecting.view.roundNumber + 1 };
    rerender(
      <LocaleProvider>
        <Phone
          view={nextRound}
          room={selecting.room}
          deadline={null}
          timerStartedAt={null}
          clock={clock}
          send={send}
        stage={null}
        />
      </LocaleProvider>,
    );
    expect(screen.queryByText("Your pick")).toBeNull();
  });
});

describe("reveal phase", () => {
  it("renders the phone reveal", () => {
    renderPhone("Phone: Maya reveal matched", mockSend());
    expect(screen.getByText("Prompt 7 of 10")).toBeTruthy();
    expect(screen.getByText("You read the room!")).toBeTruthy();
  });
});

function stageOf(label: string): MltHostView {
  const preview = findPreview(label);
  const stage = preview.stage;
  if (stage === undefined) throw new Error(`${label} has no stage fixture`);
  return stage;
}

describe("no-TV stage", () => {
  it("shows who has voted above the ballot during the vote", () => {
    const label = "Phone (no-TV): Dov vote selecting";
    renderPhone(label, mockSend(), stageOf(label));
    expect(screen.getByText("Voted so far (4 of 6)")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Lock in vote" })).toBeTruthy();
  });

  it("shows who has voted above a locked ballot too", () => {
    const label = "Phone (no-TV): Dov vote locked in";
    renderPhone(label, mockSend(), stageOf(label));
    expect(screen.getByText("Voted so far (4 of 6)")).toBeTruthy();
    expect(screen.getByText("Vote locked in")).toBeTruthy();
  });

  it("shows the settled reveal ceremony alongside the personal result", () => {
    const label = "Phone (no-TV): Priya reveal settled";
    renderPhone(label, mockSend(), stageOf(label));
    expect(screen.getByText("Most likely!")).toBeTruthy();
    expect(screen.getByText("You read the room!")).toBeTruthy();
  });

  it("renders no stage region in a shared-screen room", () => {
    renderPhone("Phone: Dov vote selecting", mockSend());
    expect(screen.queryByText(/Voted so far/)).toBeNull();
  });
});

describe("the strip", () => {
  it("carries the prompt number and the timer while voting, locked or not", () => {
    for (const label of ["Phone: Dov vote selecting", "Phone: Dov vote locked in"]) {
      renderPhone(label, mockSend());
      expect(screen.getByText("Prompt 7 of 10")).toBeTruthy();
      expect(screen.getAllByRole("timer")).toHaveLength(1);
      cleanup();
    }
  });
});

describe("room code in the strip", () => {
  function phonePreviews() {
    return mostLikelyToPreviews.filter(
      (preview) => preview.surface === "phone" && isPlayerView(preview.view),
    );
  }

  it("has a no-TV preview for every phase", () => {
    const phases = new Set(
      phonePreviews()
        .filter((preview) => !preview.room.sharedScreen)
        .map((preview) => preview.view.phase),
    );
    expect(phases).toEqual(new Set(mltPhaseSchema.options));
  });

  it("shows the room code in a no-TV room and hides it on a shared screen, in every phase", () => {
    for (const preview of phonePreviews()) {
      renderPhone(preview.label, mockSend(), preview.stage ?? null);
      const shown = screen.queryByText(`Room ${preview.room.code}`) !== null;
      expect({ label: preview.label, shown }).toEqual({
        label: preview.label,
        shown: !preview.room.sharedScreen,
      });
      cleanup();
    }
  });
});
