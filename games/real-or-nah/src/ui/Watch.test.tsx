// @vitest-environment happy-dom
// What someone who joined mid-game sees of a reveal, drawn from the TV's own fixtures.
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { LocaleProvider } from "@opg/i18n";
import { planLiesOf, ronHostViewSchema } from "../types";
import { realOrNahPreviews } from "./preview";
import { Watch } from "./Watch";

afterEach(cleanup);

/** The TV preview called `label`, on a joiner's phone, `elapsedMs` into its phase. */
function watch(label: string, elapsedMs = 60_000) {
  const preview = realOrNahPreviews.find((each) => each.label === label);
  if (preview === undefined || preview.room.role !== "host") throw new Error(`no TV preview labelled ${label}`);
  const { room } = preview;
  const view = ronHostViewSchema.parse(preview.view);
  const deadline = room.game?.deadline ?? null;
  const timerStartedAt = room.game?.timerStartedAt ?? room.serverNow;
  render(
    <LocaleProvider>
      <Watch
        view={view}
        room={{ ...room, role: "player", you: "joiner" }}
        deadline={deadline}
        timerStartedAt={timerStartedAt}
        clock={{ now: () => timerStartedAt + elapsedMs }}
      />
    </LocaleProvider>,
  );
}

function title(): string {
  return screen.getByRole("heading", { level: 1 }).textContent ?? "";
}

describe("Watch", () => {
  it("shows the finished fact, who found it, and every lie with its author", () => {
    watch("Host: reveal with a house lie");
    expect(title()).toContain("emus");
    expect(screen.getByText("REAL")).toBeTruthy();
    expect(screen.getByText("Found by")).toBeTruthy();
    expect(screen.getByText("House lie")).toBeTruthy();
    expect(screen.getAllByText("Written by")).toHaveLength(7);
    expect(screen.getAllByText("Fooled nobody").length).toBeGreaterThan(0);
  });

  it("starts with the blank and nothing else given away", () => {
    watch("Host: reveal with a house lie", 0);
    expect(title()).not.toContain("emus");
    expect(screen.queryByText("emus")).toBeNull();
    expect(screen.queryByText("Written by")).toBeNull();
    expect(screen.queryByText("Found by")).toBeNull();
  });

  it("says so when nobody found the truth", () => {
    const preview = realOrNahPreviews.find((each) => each.label === "Host: reveal with a house lie");
    if (preview === undefined || preview.room.role !== "host") throw new Error("no reveal preview");
    const { room } = preview;
    const view = ronHostViewSchema.parse(preview.view);
    if (view.reveal === null) throw new Error("that preview has no reveal");
    render(
      <LocaleProvider>
        <Watch
          view={{ ...view, reveal: { ...view.reveal, foundByIds: [] } }}
          room={{ ...room, role: "player", you: "joiner" }}
          deadline={null}
          timerStartedAt={room.serverNow}
          clock={{ now: () => room.serverNow + 60_000 }}
        />
      </LocaleProvider>,
    );
    expect(screen.getByText("Nobody found it! Tricky one.")).toBeTruthy();
  });

  it("leaves out the lie of a player who was removed", () => {
    // The plan was frozen before the kick, so it still counts the lie that has left the ballot.
    const preview = realOrNahPreviews.find((each) => each.label === "Host: reveal after a kick");
    const reveal = ronHostViewSchema.parse(preview?.view).reveal;
    watch("Host: reveal after a kick");
    expect(planLiesOf(reveal ?? { lies: [] })).not.toHaveLength(reveal?.lies.length ?? 0);
    expect(screen.getAllByText("Written by")).toHaveLength(reveal?.lies.length ?? 0);
  });
});
