// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { ServerClock } from "@opg/ui";
import { en, LocaleProvider } from "@opg/i18n";
import type { SketchAction, SketchPlayerView } from "../state";
import { Phone } from "./Phone";
import { sketchPhonePlayerPreviews } from "./preview";

afterEach(() => {
  cleanup();
  window.sessionStorage.clear();
});

const CLOCK: ServerClock = { now: () => 1_735_689_600_000 };

function previewOf(label: string) {
  const preview = sketchPhonePlayerPreviews.find((each) => each.label === label);
  if (preview === undefined) throw new Error(`no phone preview called ${label}`);
  return preview;
}

function renderPhone(label: string, clock: ServerClock = CLOCK, change: Partial<SketchPlayerView> = {}) {
  const preview = previewOf(label);
  const send = vi.fn<(action: SketchAction) => void>();
  const game = preview.room.game;
  render(
    <LocaleProvider>
      <Phone
        view={{ ...preview.view, ...change }}
        room={preview.room}
        deadline={game?.deadline ?? null}
        timerStartedAt={game?.timerStartedAt ?? null}
        clock={clock}
        send={send}
        stage={preview.room.sharedScreen ? null : preview.view}
      />
    </LocaleProvider>,
  );
  return { preview, send };
}

describe("the phone screens", () => {
  it("names the game on every phase", () => {
    for (const preview of sketchPhonePlayerPreviews) {
      renderPhone(preview.label);
      expect(screen.getAllByText(en.sketchPhone.title).length).toBeGreaterThan(0);
      cleanup();
    }
  });

  it("sends the words a player types, at the length limit", () => {
    const { send, preview } = renderPhone("Phone: Maya writing");
    expect(screen.getByText(en.sketchPhone.startChain)).toBeTruthy();
    expect(screen.getByText(en.sketchPhone.writeHint)).toBeTruthy();
    const input = screen.getByLabelText<HTMLInputElement>(en.sketchPhone.writeSomething);
    expect(input.maxLength).toBe(50);
    fireEvent.change(input, { target: { value: "  a cat   on a bike " } });
    // Whitespace is collapsed, so the room stores one clean phrase.
    fireEvent.click(screen.getByRole("button", { name: en.sketchPhone.sendIt }));
    expect(preview.view.myLinkId).not.toBeNull();
    expect(send).toHaveBeenCalledWith({ type: "words", text: "a cat on a bike" });
  });

  it("will not send an empty phrase", () => {
    const { send } = renderPhone("Phone: Maya writing");
    fireEvent.click(screen.getByRole("button", { name: en.sketchPhone.sendIt }));
    expect(send).not.toHaveBeenCalled();
  });

  it("offers three phrases from the room's packs to start from, each one a tap away", () => {
    const { preview } = renderPhone("Phone: Maya writing");
    const input = screen.getByLabelText<HTMLInputElement>(en.sketchPhone.writeSomething);
    const [first, second] = preview.view.mySuggestions;
    if (first === undefined || second === undefined) throw new Error("expected the packs' phrases");
    expect(preview.view.mySuggestions).toHaveLength(3);
    expect(screen.getByRole("button", { name: first })).toBeTruthy();
    expect(screen.getByRole("button", { name: second })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: second }));
    expect(input.value).toBe(second);
  });

  it("shows the drawing a describer has to put into words", () => {
    renderPhone("Phone: Noa describing");
    expect(screen.getByText(en.sketchPhone.whatIsThis)).toBeTruthy();
    expect(screen.getByText(en.sketchPhone.describeHint)).toBeTruthy();
    // The drawing's own label is what a screen reader announces where the picture is.
    expect(screen.getAllByText(/'s drawing$/).length).toBeGreaterThan(0);
  });

  it("draws, offers a squiggle, and hands the drawing in", () => {
    const { send, preview } = renderPhone("Phone: Sam drawing");
    expect(screen.getByText(en.sketchPhone.drawThisNoWords)).toBeTruthy();
    expect(screen.getByRole("button", { name: en.sketchPhone.cantDrawSendSquiggle })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: en.sketchPhone.imDone }));
    expect(send).toHaveBeenCalledWith({ type: "done", linkId: preview.view.myLinkId });
  });

  it("says who it went to and how many are still going", () => {
    renderPhone("Phone: Maya sent");
    expect(screen.getByText("Sent to Dov")).toBeTruthy();
    expect(screen.getByText("Now it's in Dov's hands.")).toBeTruthy();
    expect(screen.getByText("Waiting for 7 more")).toBeTruthy();
    expect(screen.getByText(en.sketchPhone.nextUpDrawing)).toBeTruthy();

    cleanup();
    renderPhone("Phone: Maya sent, one player left");
    expect(screen.getByText("Waiting for 1 more")).toBeTruthy();

    cleanup();
    renderPhone("Phone: Maya sent, two players left");
    expect(screen.getByText("Waiting for 2 more")).toBeTruthy();

    cleanup();
    renderPhone("Phone: Maya sent the first line");
    expect(screen.getByText(en.sketchPhone.nextUpWords)).toBeTruthy();
  });

  it("promises a drawing, not more writing, once words are sent", () => {
    renderPhone("Phone: Maya sent the first line");
    expect(screen.getByText("Next up: words to draw")).toBeTruthy();
    expect(screen.queryByText(/words to write/)).toBeNull();
  });

  it("names no chain while waiting: none is on stage until the replay", () => {
    renderPhone("Phone: Maya sent");
    expect(screen.getByText("Sent to Dov")).toBeTruthy();
    expect(screen.queryByText(/^Chain \d/)).toBeNull();
  });

  it("tells the last describer that their words end the chain", () => {
    const { preview } = renderPhone("Phone: Noa describing the last link");
    expect(preview.view.roundNumber).toBe(preview.view.roundCount);
    expect(screen.getByText(en.sketchPhone.describeLastHint)).toBeTruthy();
    expect(screen.queryByText(en.sketchPhone.describeHint)).toBeNull();
  });

  it("promises the replay, not another link, once the last one is sent", () => {
    renderPhone("Phone: Maya sent the last link");
    expect(screen.getByText(en.sketchPhone.nextUpReplay)).toBeTruthy();
    expect(screen.queryByText(en.sketchPhone.nextUpWords)).toBeNull();
  });

  it("promises the replay after a last drawing, in a game dealt one round per player", () => {
    renderPhone("Phone: Maya sent", CLOCK, { roundNumber: 8, roundCount: 8 });
    expect(screen.getByText(en.sketchPhone.nextUpReplay)).toBeTruthy();
    expect(screen.queryByText(en.sketchPhone.nextUpDrawing)).toBeNull();
  });

  it("keeps describing on for a table whose deal has a drawing after this round", () => {
    renderPhone("Phone: Noa describing the last link", CLOCK, { roundNumber: 7, roundCount: 8 });
    expect(screen.getByText(en.sketchPhone.describeHint)).toBeTruthy();
    expect(screen.queryByText(en.sketchPhone.describeLastHint)).toBeNull();
  });

  it("waits, rather than drawing, when it was pulled in mid-round", () => {
    const { preview } = renderPhone("Phone: Sam pulled in, nothing to draw");
    expect(preview.view.myLinkId).toBeNull();
    expect(screen.getByText(en.sketchPhone.waitingOnLink)).toBeTruthy();
  });

  it("lets the presenter walk their own chain", () => {
    const { send } = renderPhone("Phone: Priya presenting");
    expect(screen.getByText(en.sketchPhone.yourChainOnTv)).toBeTruthy();
    expect(screen.getByText(en.sketchPhone.yourChainHint)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: en.sketchPhone.nextLink }));
    expect(send).toHaveBeenCalledWith({ type: "next-link" });
  });

  it("counts the presenter's fallback down while the link stays up", () => {
    vi.useFakeTimers();
    try {
      let now = CLOCK.now();
      renderPhone("Phone: Priya presenting", { now: () => now });
      expect(screen.getByText("Moves on by itself in 25")).toBeTruthy();
      now += 1000;
      act(() => {
        vi.advanceTimersByTime(1000);
      });
      expect(screen.getByText("Moves on by itself in 24")).toBeTruthy();
    } finally {
      vi.useRealTimers();
    }
  });

  it("does not send the presenter to a TV in a phone-only room", () => {
    const { preview } = renderPhone("Phone (no-TV): Priya presenting");
    expect(preview.room.sharedScreen).toBe(false);
    expect(preview.view.isPresenter).toBe(true);
    expect(screen.queryByText(en.sketchPhone.yourChainOnTv)).toBeNull();
    expect(screen.getByText("Priya's chain")).toBeTruthy();
    // The phone is the stage: a strip of the chain, then the link before and the one shown.
    expect(screen.getByLabelText(/^Link \d+ of \d+$/)).toBeTruthy();
    expect(screen.getAllByText(/'s (words|drawing)$/).length).toBeGreaterThanOrEqual(2);
  });

  it("tells everyone else to look up when there is a shared screen", () => {
    const { preview } = renderPhone("Phone: Sam watching");
    expect(preview.room.sharedScreen).toBe(true);
    expect(screen.getByText(en.sketchPhone.lookUp)).toBeTruthy();
  });

  it("carries the revealed chain on a phone with no TV", () => {
    const { preview } = renderPhone("Phone (no-TV): Sam watching");
    expect(preview.room.sharedScreen).toBe(false);
    expect(screen.getAllByText(/'s (words|drawing)$/).length).toBeGreaterThan(0);
  });

  it("locks in a vote for someone else's link", () => {
    const { send, preview } = renderPhone("Phone: Sam voting");
    const lockIn = screen.getByRole("button", { name: en.sketchPhone.lockIn });
    expect(lockIn.hasAttribute("disabled")).toBe(true);
    const first = screen.getAllByRole("button").find((button) => button.textContent?.includes("'s "));
    if (first === undefined) throw new Error("no vote options rendered");
    const option = within(first).getByText(/words|drawing/);
    fireEvent.click(option);
    fireEvent.click(screen.getByRole("button", { name: en.sketchPhone.lockIn }));
    expect(send).toHaveBeenCalledTimes(1);
    const sent = send.mock.calls[0]?.[0];
    expect(sent?.type).toBe("vote");
    const linkId = sent?.type === "vote" ? sent.linkId : "";
    expect(preview.view.options?.some((each) => each.id === linkId && !each.mine)).toBe(true);
  });

  it("cannot vote for its own link", () => {
    renderPhone("Phone: Sam voting");
    const mine = screen.getAllByText(en.sketchPhone.yours);
    expect(mine.length).toBeGreaterThan(0);
    const own = mine[0]?.closest("button");
    expect(own?.hasAttribute("disabled")).toBe(true);
  });

  it("crowns the favourite and says how your own links did", () => {
    renderPhone("Phone: Priya favourite");
    expect(screen.getAllByText(en.sketchPhone.favourite).length).toBeGreaterThan(0);
    expect(screen.getByText(/\+400/)).toBeTruthy();
  });

  it("tells each player how their own link did in the favourite round", () => {
    const { preview } = renderPhone("Phone: Sam favourite");
    expect(preview.view.favouriteId).not.toBeNull();
    expect(screen.getAllByText(/\+\d+/).length).toBeGreaterThan(1);
  });

  it("still crowns the favourite when the vote counts arrive empty", () => {
    const preview = previewOf("Phone: Priya favourite");
    render(
      <LocaleProvider>
        <Phone
          view={{ ...preview.view, voteCounts: {} }}
          room={preview.room}
          deadline={null}
          timerStartedAt={null}
          clock={CLOCK}
          send={vi.fn<(action: SketchAction) => void>()}
          stage={null}
        />
      </LocaleProvider>,
    );
    expect(screen.getByText(en.sketchPhone.favourite)).toBeTruthy();
    expect(screen.getByText(/\+0/)).toBeTruthy();
  });

  it.each(["Phone: Priya favourite", "Phone (no-TV): Priya favourite"])("offers to save the chain: %s", async (label) => {
    // happy-dom has no 2D canvas, so the picture cannot be made: the button says so.
    vi.spyOn(console, "warn").mockImplementation(() => {});
    renderPhone(label);
    fireEvent.click(screen.getByRole("button", { name: en.sketchPhone.saveChain }));
    expect(await screen.findByRole("button", { name: en.kit.keepsake.failed })).toBeTruthy();
    vi.restoreAllMocks();
  });

  it.each(["Phone: Priya presenting", "Phone: Sam watching", "Phone: Sam voting"])(
    "does not offer it before the chain's favourite: %s",
    (label) => {
      renderPhone(label);
      expect(screen.queryByRole("button", { name: en.sketchPhone.saveChain })).toBeNull();
    },
  );

  it("says so plainly when nobody voted for a favourite", () => {
    const preview = previewOf("Phone: Priya favourite");
    render(
      <LocaleProvider>
        <Phone
          view={{ ...preview.view, favouriteId: null, links: [], voteCounts: {} }}
          room={preview.room}
          deadline={null}
          timerStartedAt={null}
          clock={CLOCK}
          send={vi.fn<(action: SketchAction) => void>()}
          stage={null}
        />
      </LocaleProvider>,
    );
    expect(screen.getAllByText(en.sketchPhone.favourite).length).toBeGreaterThan(0);
    expect(screen.queryByText(/\+\d/)).toBeNull();
  });

  it("puts the drawing it was handed in front of the describer", () => {
    const { preview } = renderPhone("Phone: Noa describing");
    expect(preview.view.input?.doodle).not.toBeNull();
    expect(screen.getByText(en.sketchPhone.whatIsThis)).toBeTruthy();
  });

  it("describes words, rather than a drawing, when that is all it was handed", () => {
    const preview = previewOf("Phone: Noa describing");
    const words = { id: "c0s0", kind: "words" as const, authorId: "maya", text: "a cat on a bike", doodle: null };
    render(
      <LocaleProvider>
        <Phone
          view={{ ...preview.view, input: words }}
          room={preview.room}
          deadline={null}
          timerStartedAt={null}
          clock={CLOCK}
          send={vi.fn<(action: SketchAction) => void>()}
          stage={null}
        />
      </LocaleProvider>,
    );
    expect(screen.getByText(/a cat on a bike/)).toBeTruthy();
  });

  it("writes the first line with nothing handed to it at all", () => {
    const preview = previewOf("Phone: Maya writing");
    render(
      <LocaleProvider>
        <Phone
          view={{ ...preview.view, input: null }}
          room={preview.room}
          deadline={null}
          timerStartedAt={null}
          clock={CLOCK}
          send={vi.fn<(action: SketchAction) => void>()}
          stage={null}
        />
      </LocaleProvider>,
    );
    expect(screen.getByText(en.sketchPhone.startChain)).toBeTruthy();
    expect(screen.queryByText(en.sketchPhone.itCameFrom.replace("{label}", ""))).toBeNull();
  });

  it("shows the words that went, and lists who is still going with what they are doing", () => {
    renderPhone("Phone: Maya sent the first line");
    expect(screen.getByText("“a cat riding a skateboard”")).toBeTruthy();
    cleanup();
    renderPhone("Phone: Maya sent round 4");
    expect(screen.getByText("Maya's drawing")).toBeTruthy();
    expect(screen.getAllByText(en.sketchPhone.drawing)).toHaveLength(3);
    expect(screen.queryByText(/BKTZ/)).toBeNull();
  });

  it("drops the waiting list when everyone is in, and the name when nobody has the link", () => {
    const { preview } = renderPhone("Phone: Maya sent", CLOCK, { sentToId: null });
    expect(screen.getByText(en.sketchPhone.sent)).toBeTruthy();
    cleanup();
    renderPhone("Phone: Maya sent", CLOCK, { doneIds: preview.view.playerIds });
    expect(screen.queryByText(/^Waiting for/)).toBeNull();
  });

  it.each([
    ["Phone (no-TV): Priya writing, longest phrase", "Phone: Maya writing"],
    ["Phone (no-TV): Sam drawing round 4", "Phone: Sam drawing round 4"],
    ["Phone (no-TV): Maya describing the last link, longest name", "Phone: Noa describing"],
  ])("counts who is done on a phone with no TV to show it: %s", (noTv, besideTv) => {
    renderPhone(noTv);
    expect(screen.getByText("5 / 8")).toBeTruthy();
    cleanup();
    renderPhone(besideTv);
    expect(screen.queryByText(/^\d \/ 8$/)).toBeNull();
  });

  it("marks the picked link in words as well as colour", () => {
    renderPhone("Phone: Sam voting");
    expect(screen.queryByText(en.sketchPhone.picked)).toBeNull();
    const leo = screen.getAllByRole("button").find((button) => button.textContent?.includes("Leo"));
    if (leo === undefined) throw new Error("no link by Leo");
    fireEvent.click(leo);
    expect(within(leo).getByText(en.sketchPhone.picked)).toBeTruthy();
    expect(leo.getAttribute("aria-pressed")).toBe("true");
  });

  it("tells a watcher with no TV who has the Next button", () => {
    renderPhone("Phone (no-TV): Sam watching");
    expect(screen.getByText("Priya has the Next button")).toBeTruthy();
    expect(screen.getByText("Moves on by itself in 25")).toBeTruthy();
  });
});
