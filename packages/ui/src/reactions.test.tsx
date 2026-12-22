import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ReactElement } from "react";
import { REACTION_COOLDOWN_MS } from "@opg/protocol";
import type { ReactionId } from "@opg/protocol";
import { LocaleProvider } from "@opg/i18n";
import { TvHeader } from "./chrome";
import { ReactionBar, ReactionStampsProvider } from "./reactions";
import type { ReactionStamp } from "./reactions";

function renderUi(ui: ReactElement) {
  return render(<LocaleProvider>{ui}</LocaleProvider>);
}

function button(name: string): HTMLElement {
  return screen.getByRole("button", { name });
}

function advance(ms: number): void {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
}

const HEADER = <TvHeader variant="game" gameName="Imposter" progress="Word 1 of 6" roomCode="BKTZ" />;

const STAMPS: ReactionStamp[] = [
  { key: 1, slot: 0, reaction: "haha", avatar: "star" },
  { key: 2, slot: 2, reaction: "sus", avatar: "cat" },
];

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  window.localStorage.clear();
});

describe("ReactionBar", () => {
  it("offers four named reactions in a named group", () => {
    renderUi(<ReactionBar onReact={vi.fn<(reaction: ReactionId) => void>()} />);
    expect(screen.getByRole("region", { name: "Reactions" })).toBeTruthy();
    expect(screen.getAllByRole("button").map((each) => each.getAttribute("aria-label"))).toEqual([
      "Haha",
      "Whoa",
      "Clap",
      "Sus",
    ]);
  });

  it("sends one, then rests all four for the cooldown without dropping focus", () => {
    const onReact = vi.fn<(reaction: ReactionId) => void>();
    renderUi(<ReactionBar onReact={onReact} />);
    button("Whoa").focus();
    fireEvent.click(button("Whoa"));
    fireEvent.click(button("Whoa"));
    fireEvent.click(button("Sus"));
    expect(onReact.mock.calls).toEqual([["whoa"]]);
    expect(button("Sus").getAttribute("aria-disabled")).toBe("true");
    expect(document.activeElement).toBe(button("Whoa"));

    // Still resting when the server's own cooldown ends: a tap that lands early is lost there.
    advance(REACTION_COOLDOWN_MS);
    fireEvent.click(button("Sus"));
    expect(onReact).toHaveBeenCalledTimes(1);

    advance(500);
    expect(button("Sus").getAttribute("aria-disabled")).toBe("false");
    fireEvent.click(button("Sus"));
    expect(onReact).toHaveBeenLastCalledWith("sus");
  });

  it("tells the screen above how tall it is, and takes that back when it leaves", () => {
    const { unmount } = renderUi(<ReactionBar onReact={vi.fn<(reaction: ReactionId) => void>()} />);
    const root = document.documentElement.style;
    expect(root.getPropertyValue("--opg-reactions-h")).toMatch(/px$/);
    unmount();
    expect(root.getPropertyValue("--opg-reactions-h")).toBe("");
  });

  it("puts a stamp on the button it belongs to", () => {
    renderUi(
      <ReactionStampsProvider value={STAMPS}>
        <ReactionBar onReact={vi.fn<(reaction: ReactionId) => void>()} />
      </ReactionStampsProvider>,
    );
    const stamped = screen.getAllByTestId("reaction-stamp").map((each) => each.closest("button")?.getAttribute("aria-label"));
    expect(stamped).toEqual(["Haha", "Sus"]);
  });
});

describe("reactions on the TV", () => {
  it("shows each stamp in the header, hidden from screen readers", () => {
    renderUi(<ReactionStampsProvider value={STAMPS}>{HEADER}</ReactionStampsProvider>);
    const stamps = screen.getAllByTestId("reaction-stamp");
    expect(stamps.map((each) => each.querySelector("[data-reaction]")?.getAttribute("data-reaction"))).toEqual([
      "haha",
      "sus",
    ]);
    expect(stamps.every((each) => each.closest('[aria-hidden="true"]') !== null)).toBe(true);
  });

  it("adds nothing to a header when nobody has reacted", () => {
    renderUi(HEADER);
    expect(screen.queryByTestId("reaction-stamp")).toBeNull();
  });
});
