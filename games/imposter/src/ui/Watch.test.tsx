// @vitest-environment happy-dom
// What someone who joined mid-game sees of a reveal, drawn from the TV's own fixtures.
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { LocaleProvider } from "@opg/i18n";
import { imposterHostViewSchema } from "../state";
import { imposterPreviews } from "./preview";
import { Watch } from "./Watch";

afterEach(cleanup);

/** The TV preview called `label`, on a joiner's phone, `elapsedMs` into its phase. */
function watch(label: string, elapsedMs = 60_000) {
  const preview = imposterPreviews.find((each) => each.label === label);
  if (preview === undefined || preview.room.role !== "host") throw new Error(`no TV preview labelled ${label}`);
  const { room } = preview;
  const view = imposterHostViewSchema.parse(preview.view);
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
  it("shows the votes and the verdict", () => {
    watch("Host: reveal wrong");
    expect(title()).toBe("The votes are in");
    expect(screen.getByText("Not the imposter")).toBeTruthy();
  });

  it("keeps the verdict back until the TV gives it away", () => {
    watch("Host: reveal wrong", 0);
    expect(screen.queryByText("Not the imposter")).toBeNull();
  });

  it("shows the round's result and marks nobody as you", () => {
    watch("Host: result caught got it");
    expect(title()).toBe("The votes are in");
    expect(screen.getByText("Stolen!")).toBeTruthy();
    expect(screen.queryByText(/\(you\)/)).toBeNull();
  });

  it("lets a cancelled word's card be the title", () => {
    const preview = imposterPreviews.find((each) => each.label === "Host: result");
    if (preview === undefined || preview.room.role !== "host") throw new Error("no result preview");
    const { room } = preview;
    const view = imposterHostViewSchema.parse(preview.view);
    render(
      <LocaleProvider>
        <Watch
          view={{ ...view, caught: null }}
          room={{ ...room, role: "player", you: "joiner" }}
          deadline={null}
          timerStartedAt={null}
          clock={{ now: () => room.serverNow }}
        />
      </LocaleProvider>,
    );
    expect(title()).not.toBe("The votes are in");
  });
});
