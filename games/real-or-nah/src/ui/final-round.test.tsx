// @vitest-environment happy-dom
// Every screen that names a price in the final round has to name the doubled one.
import { afterEach, expect, it } from "vitest";
import { cleanup, render } from "@testing-library/react";
import type { ServerClock } from "@opg/ui";
import { LocaleProvider } from "@opg/i18n";
import type { HostRoomView, PlayerRoomView } from "@opg/protocol";
import type { RonHostView, RonPlayerView } from "../types";
import { Host } from "./Host";
import { Phone } from "./Phone";
import { realOrNahPreviews } from "./preview";

afterEach(cleanup);

function isHostView(view: RonHostView | RonPlayerView): view is RonHostView {
  return "votedIds" in view;
}

function screenFor(view: RonHostView | RonPlayerView, room: HostRoomView | PlayerRoomView) {
  const clock: ServerClock = { now: () => room.serverNow };
  const timing = { deadline: room.game?.deadline ?? null, timerStartedAt: room.game?.timerStartedAt ?? null, clock };
  if (room.role === "host" && isHostView(view)) return <Host view={view} room={room} {...timing} />;
  if (room.role === "player" && !isHostView(view)) {
    return <Phone view={view} room={room} {...timing} send={() => undefined} />;
  }
  throw new Error("the view does not match its room");
}

function textOf(label: string): string {
  const preview = realOrNahPreviews.find((each) => each.label === label);
  if (preview === undefined) throw new Error(`no preview labelled ${label}`);
  const { container } = render(<LocaleProvider>{screenFor(preview.view, preview.room)}</LocaleProvider>);
  return container.textContent ?? "";
}

it.each([
  ["Host: worst case, final round, reveal table (8 lies, one fooled seven)", "2×Final Round!", "+2,000 each"],
  ["Host: worst case, final round, reveal table (8 lies, one fooled seven)", "2×Final Round!", "+7,000"],
  ["Phone: final round, Dov found the truth", "2×Final Round!", "+2,000"],
])("%s: badge and doubled points", (label, badge, points) => {
  const text = textOf(label);
  expect(text).toContain(badge);
  expect(text).toContain(points);
});

it("shows no badge on an ordinary round", () => {
  expect(textOf("Host: write")).not.toContain("2×");
});
