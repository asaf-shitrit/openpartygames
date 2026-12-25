import { PING_EVERY_MS } from "@opg/protocol";
import { describe, expect, it } from "vitest";
import { isSilent, lastHeard, nextCheck, SILENT_AFTER_MS, someoneWaits } from "./silence";

const NOW = 1_700_000_000_000;
const LONG_AGO = NOW - SILENT_AFTER_MS;

describe("silence", () => {
  it("allows two missed pings, and a tab whose timers run once a minute", () => {
    expect(SILENT_AFTER_MS).toBeGreaterThan(2 * PING_EVERY_MS);
    expect(isSilent(NOW - 60_000, NOW)).toBe(false);
  });

  it("goes by the newest of the ping, the frame and the connection itself", () => {
    expect(lastHeard(NOW, undefined, null)).toBe(NOW);
    expect(lastHeard(NOW, NOW + 1, null)).toBe(NOW + 1);
    expect(lastHeard(NOW, NOW + 1, new Date(NOW + 2))).toBe(NOW + 2);
    expect(lastHeard(NOW, NOW + 3, new Date(NOW + 2))).toBe(NOW + 3);
  });

  it("starts exactly at the limit, which is when the check rings", () => {
    expect(isSilent(LONG_AGO + 1, NOW)).toBe(false);
    expect(isSilent(LONG_AGO, NOW)).toBe(true);
  });

  it("holds up only someone who is still there", () => {
    expect(someoneWaits([LONG_AGO, NOW], NOW)).toBe(true);
    expect(someoneWaits([LONG_AGO, LONG_AGO], NOW)).toBe(false);
    expect(someoneWaits([], NOW)).toBe(false);
  });

  it("checks when the player heard longest ago runs out of time", () => {
    expect(nextCheck([NOW, NOW - 5_000], NOW)).toBe(NOW - 5_000 + SILENT_AFTER_MS);
  });

  it("checks at once for someone already past the limit, never in the past", () => {
    expect(nextCheck([NOW, LONG_AGO - 90_000], NOW)).toBe(NOW);
  });

  it("has nothing to check when everyone is silent or one player is left", () => {
    expect(nextCheck([LONG_AGO, LONG_AGO], NOW)).toBeNull();
    expect(nextCheck([NOW], NOW)).toBeNull();
    expect(nextCheck([], NOW)).toBeNull();
  });
});
