// @vitest-environment happy-dom
// What someone who joined mid-game sees of a reveal, drawn from the TV's own fixtures.
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { LocaleProvider } from "@opg/i18n";
import { sketchPhoneHostPreviews } from "./preview";
import { Watch } from "./Watch";

afterEach(cleanup);

/** The TV preview called `label`, on a joiner's phone, `elapsedMs` into its phase. */
function watch(label: string, elapsedMs = 60_000) {
  const preview = sketchPhoneHostPreviews.find((each) => each.label === label);
  if (preview === undefined || preview.surface !== "host") throw new Error(`no TV preview labelled ${label}`);
  const { room, view } = preview;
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
  it("names whose chain is playing and shows its newest links", () => {
    watch("Host: replay");
    expect(title()).toBe("Priya's chain");
    expect(screen.getByText("a duck with a briefcase")).toBeTruthy();
  });

  it("shows the room's favourite link", () => {
    watch("Host: favourite");
    expect(title()).toMatch(/favourite/i);
    expect(screen.getByText("4 votes")).toBeTruthy();
  });
});
