// @vitest-environment happy-dom
// What someone who joined mid-game sees of a reveal, drawn from the TV's own fixtures.
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { en, LocaleProvider } from "@opg/i18n";
import type { SketchHostView } from "../state";
import { linkLabel } from "./common";
import { sketchPhoneHostPreviews } from "./preview";
import { Watch } from "./Watch";

afterEach(cleanup);

/** The TV preview called `label`, on a joiner's phone, `elapsedMs` into its phase. */
function watch(label: string, elapsedMs = 60_000): SketchHostView {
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
  return view;
}

function title(): string {
  return screen.getByRole("heading", { level: 1 }).textContent ?? "";
}

describe("Watch", () => {
  it("names whose chain is playing and shows its newest links", () => {
    const { links } = watch("Host: replay");
    expect(title()).toBe("Priya's chain");
    const [words, drawing] = (links ?? []).slice(-2);
    if (words?.kind !== "words" || drawing?.kind !== "drawing") throw new Error("the fixture should end on a drawing");
    expect(screen.getByText(words.text ?? "")).toBeTruthy();
    // Once under the drawing, once as the drawing's own spoken label.
    expect(screen.getAllByText(linkLabel(en, "drawing", "Leo"))).toHaveLength(2);
  });

  it("shows the room's favourite link", () => {
    watch("Host: favourite");
    expect(title()).toMatch(/favourite/i);
    expect(screen.getByText("4 votes")).toBeTruthy();
  });
});
