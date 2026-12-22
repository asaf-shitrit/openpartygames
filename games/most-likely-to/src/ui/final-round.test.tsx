// @vitest-environment happy-dom
// Every screen that names a price in the final round has to name the doubled one.
import { afterEach, expect, it } from "vitest";
import { cleanup, render } from "@testing-library/react";
import type { ServerClock } from "@opg/ui";
import { LocaleProvider } from "@opg/i18n";
import type { HostRoomView, PlayerRoomView } from "@opg/protocol";
import type { MltHostView, MltPlayerView } from "../state";
import { Host } from "./Host";
import { Phone } from "./Phone";
import { mostLikelyToPreviews } from "./preview";

afterEach(cleanup);

function isHostView(view: MltHostView | MltPlayerView): view is MltHostView {
  return "votedIds" in view;
}

function screenFor(view: MltHostView | MltPlayerView, room: HostRoomView | PlayerRoomView, stage: MltHostView | null) {
  const clock: ServerClock = { now: () => room.serverNow };
  const timing = { deadline: room.game?.deadline ?? null, timerStartedAt: room.game?.timerStartedAt ?? null, clock };
  if (room.role === "host" && isHostView(view)) return <Host view={view} room={room} {...timing} />;
  if (room.role === "player" && !isHostView(view)) {
    return <Phone view={view} room={room} {...timing} send={() => undefined} stage={stage} />;
  }
  throw new Error("the view does not match its room");
}

function textOf(label: string): string {
  const preview = mostLikelyToPreviews.find((each) => each.label === label);
  if (preview === undefined) throw new Error(`no preview labelled ${label}`);
  const { container } = render(<LocaleProvider>{screenFor(preview.view, preview.room, preview.stage ?? null)}</LocaleProvider>);
  return container.textContent ?? "";
}

it.each([
  ["Host: worst case, final round, reveal (8 long names, longest prompt)", "2×Final Round!", "read the room: +1,000 each"],
  ["Phone (no-TV): worst case, final round, reveal (8 long names, longest prompt)", "2×Final Round!", "+1,000. It's Wilhelmina B."],
  ["Phone (no-TV): final rounds, vote", "2×Final Rounds!", "Who's most likely to"],
])("%s: badge and doubled points", (label, badge, points) => {
  const text = textOf(label);
  expect(text).toContain(badge);
  expect(text).toContain(points);
});

it("shows no badge on an ordinary round", () => {
  expect(textOf("Host: vote")).not.toContain("2×");
});
