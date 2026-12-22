import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { GameSummary, RoomOptions } from "@opg/protocol";
import { LocaleProvider } from "@opg/i18n";
import { makeGame } from "./fixtures/room";
import { RoomOptionsCard } from "./RoomOptionsCard";

const DEFAULTS: RoomOptions = { length: "standard", pace: "normal" };

function setup(options: RoomOptions = DEFAULTS, game: GameSummary | null = makeGame()) {
  const onSetOptions = vi.fn<(changed: Partial<RoomOptions>) => void>();
  const card = (next: RoomOptions) => (
    <RoomOptionsCard options={next} selectedGame={game} onSetOptions={onSetOptions} />
  );
  const { rerender } = render(card(options), { wrapper: LocaleProvider });
  return { onSetOptions, show: (next: RoomOptions) => rerender(card(next)) };
}

/** Which answer a row marks as chosen. */
function chosenIn(row: string): string[] {
  return within(screen.getByRole("group", { name: row }))
    .getAllByRole("button", { pressed: true })
    .map((each) => each.textContent ?? "");
}

describe("RoomOptionsCard", () => {
  afterEach(cleanup);

  it("shows the room's choices", () => {
    setup({ length: "quick", pace: "normal" });
    expect(chosenIn("Length")).toEqual(["Quick"]);
    expect(chosenIn("Pace")).toEqual(["Normal"]);
  });

  it("marks the choice with a tick, not only a colour", () => {
    setup();
    expect(screen.getByRole("button", { name: "Standard" }).querySelector("svg")).not.toBeNull();
    expect(screen.getByRole("button", { name: "Quick" }).querySelector("svg")).toBeNull();
  });

  it("sends only what was tapped and shows it before the room answers", async () => {
    const { onSetOptions, show } = setup();
    await userEvent.click(screen.getByRole("button", { name: "Relaxed" }));
    expect(onSetOptions).toHaveBeenCalledExactlyOnceWith({ pace: "relaxed" });
    expect(chosenIn("Pace")).toEqual(["Relaxed"]);
    show({ length: "standard", pace: "relaxed" });
    expect(chosenIn("Pace")).toEqual(["Relaxed"]);
    await userEvent.click(screen.getByRole("button", { name: "Quick" }));
    expect(onSetOptions).toHaveBeenLastCalledWith({ length: "quick" });
  });

  it("says so when quick changes nothing for the picked game", () => {
    setup({ length: "quick", pace: "normal" }, makeGame({ name: "Sketch Phone", hasQuick: false }));
    expect(screen.getByText("Quick doesn't change Sketch Phone with this many players.")).toBeDefined();
  });

  it("keeps quiet about it otherwise", () => {
    setup(DEFAULTS, makeGame({ hasQuick: false }));
    expect(screen.queryByText(/Quick doesn't change/)).toBeNull();
    cleanup();
    setup({ length: "quick", pace: "normal" }, null);
    expect(screen.queryByText(/Quick doesn't change/)).toBeNull();
  });

  it("explains relaxed while it is on", () => {
    setup({ length: "standard", pace: "relaxed" });
    expect(screen.getByText("More time to write, draw and vote.")).toBeDefined();
  });
});
