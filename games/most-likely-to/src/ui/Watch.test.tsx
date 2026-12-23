// @vitest-environment happy-dom
// What someone who joined mid-game sees of a reveal, drawn from the TV's own fixtures.
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { LocaleProvider } from "@opg/i18n";
import { mltHostViewSchema } from "../state";
import { mostLikelyToPreviews } from "./preview";
import { Watch } from "./Watch";

afterEach(cleanup);

/** The TV preview called `label`, on a joiner's phone, `elapsedMs` into its phase. */
function watch(label: string, elapsedMs = 60_000) {
  const preview = mostLikelyToPreviews.find((each) => each.label === label);
  if (preview === undefined || preview.room.role !== "host") throw new Error(`no TV preview labelled ${label}`);
  const { room } = preview;
  const view = mltHostViewSchema.parse(preview.view);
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
  it("shows the prompt and who was picked, and marks nobody as you", () => {
    watch("Host: reveal picked");
    expect(title()).toContain("forget their own birthday party");
    expect(screen.getByText("Most likely!")).toBeTruthy();
    expect(screen.queryByText(/\(you\)/)).toBeNull();
  });

  it("keeps the verdict back until the TV gives it away", () => {
    watch("Host: reveal picked", 0);
    expect(screen.queryByText("Most likely!")).toBeNull();
  });
});
