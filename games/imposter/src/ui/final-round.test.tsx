// @vitest-environment happy-dom
// Every screen that names a price in the final round has to name the doubled one.
import { afterEach, expect, it } from "vitest";
import { cleanup, render } from "@testing-library/react";
import type { ServerClock } from "@opg/ui";
import { LocaleProvider } from "@opg/i18n";
import type { HostRoomView, PlayerRoomView } from "@opg/protocol";
import type { ImposterHostView, ImposterPlayerView } from "../state";
import { Host } from "./Host";
import { Phone } from "./Phone";
import { imposterPreviews } from "./preview";

afterEach(cleanup);

function isHostView(view: ImposterHostView | ImposterPlayerView): view is ImposterHostView {
  return "votedIds" in view;
}

function screenFor(view: ImposterHostView | ImposterPlayerView, room: HostRoomView | PlayerRoomView) {
  const clock: ServerClock = { now: () => room.serverNow };
  const timing = { deadline: room.game?.deadline ?? null, timerStartedAt: room.game?.timerStartedAt ?? null, clock };
  if (room.role === "host" && isHostView(view)) return <Host view={view} room={room} {...timing} />;
  if (room.role === "player" && !isHostView(view)) {
    return <Phone view={view} room={room} {...timing} send={() => undefined} stage={null} />;
  }
  throw new Error("the view does not match its room");
}

function textOf(label: string): string {
  const preview = imposterPreviews.find((each) => each.label === label);
  if (preview === undefined) throw new Error(`no preview labelled ${label}`);
  const { container } = render(<LocaleProvider>{screenFor(preview.view, preview.room)}</LocaleProvider>);
  return container.textContent ?? "";
}

it.each([
  ["Host: final round, last chance", "2×Final Round!", "steals 1,000 points"],
  ["Host: final round, result caught nope", "2×Final Round!", "+1,000 each"],
  ["Host: worst case, final round, reveal wrong (7 votes on the first of 8 players)", "2×Final Round!", "slipped away: +2,000"],
  ["Phone: final round, Dov reveal", "2×Final Round!", "+1,000 if they miss the word, +500 if they get it."],
  ["Phone (no-TV): final round, Priya last chance", "2×Final Round!", "you steal 1,000 points"],
  ["Phone (no-TV): final round, Dov result settled", "2×Final Round!", "+1,000 for you."],
])("%s: badge and doubled points", (label, badge, points) => {
  const text = textOf(label);
  expect(text).toContain(badge);
  expect(text).toContain(points);
});

it("shows no badge on an ordinary round", () => {
  expect(textOf("Host: clues")).not.toContain("2×");
});
