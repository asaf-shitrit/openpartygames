// @vitest-environment happy-dom
// Every screen that names a price in the final round has to name the doubled one.
import { afterEach, expect, it } from "vitest";
import { cleanup, render } from "@testing-library/react";
import type { ServerClock } from "@opg/ui";
import { en, format, LocaleProvider } from "@opg/i18n";
import type { HostRoomView, PlayerRoomView } from "@opg/protocol";
import type { DoodleHostView, DoodlePlayerView } from "../state";
import { Host } from "./Host";
import { Phone } from "./Phone";
import { doodleBluffPreviews } from "./preview";

afterEach(cleanup);

function isHostView(view: DoodleHostView | DoodlePlayerView): view is DoodleHostView {
  return "votedIds" in view;
}

function screenFor(view: DoodleHostView | DoodlePlayerView, room: HostRoomView | PlayerRoomView, stage: DoodleHostView | null) {
  const clock: ServerClock = { now: () => room.serverNow };
  const timing = { deadline: room.game?.deadline ?? null, timerStartedAt: room.game?.timerStartedAt ?? null, clock };
  if (room.role === "host" && isHostView(view)) return <Host view={view} room={room} {...timing} />;
  if (room.role === "player" && !isHostView(view)) {
    return <Phone view={view} room={room} {...timing} send={() => undefined} stage={stage} />;
  }
  throw new Error("the view does not match its room");
}

function textOf(label: string): string {
  const preview = doodleBluffPreviews.find((each) => each.label === label);
  if (preview === undefined) throw new Error(`no preview labelled ${label}`);
  const { container } = render(<LocaleProvider>{screenFor(preview.view, preview.room, preview.stage ?? null)}</LocaleProvider>);
  return container.textContent ?? "";
}

it.each([
  ["Host: worst case, final round, reveal (7 long titles, house title)", "2×Final Round!", "+2,000"],
  ["Phone (no-TV): final round, Maya reveal settled", "2×Final Round!", "Drawn by Priya+2,000"],
  ["Phone (no-TV): final round, Maya reveal settled", "2×Final Round!", "Found by+2,000 each"],
  ["Host: final round, reveal", "2×Final Round!", "Found by+2,000 each"],
  ["Host: final round, reveal", "2×Final Round!", format(en.doodleBluff.artistPointsRule, { points: "1,000" })],
  ["Phone: final round, Maya writing a title", "2×Final Round!", "Drawing 10 of 10"],
])("%s: badge and doubled points", (label, badge, points) => {
  const text = textOf(label);
  expect(text).toContain(badge);
  expect(text).toContain(points);
});

it("shows no badge on an ordinary round", () => {
  expect(textOf("Host: title")).not.toContain("2×");
});
