import type { RoomSnapshot } from "@opg/sdk";

/** When the start in this snapshot began; `makeHub`'s clock begins at the same moment. */
export const UNNUMBERED_START_AT = 1_700_000_000_000;

/**
 * A room saved in the middle of a start by the build before starts were numbered, copied from
 * what that build wrote: Ada, Bo and Cy, with Ada's Imposter still waiting for its words. A
 * deploy restores rooms like this one, so it is kept as written rather than rebuilt from today's.
 */
export const UNNUMBERED_START: RoomSnapshot = {
  version: 1,
  data: JSON.stringify({
    code: "BCDF",
    hostToken: "host-token",
    rng: 42,
    players: [
      {
        id: "t1",
        token: "t2",
        name: "Ada",
        avatar: "blob",
        crowns: 0,
        order: 0,
        connected: true,
        waitingForNextGame: false,
        disconnectedAt: null
      },
      {
        id: "t3",
        token: "t4",
        name: "Bo",
        avatar: "toast",
        crowns: 0,
        order: 1,
        connected: true,
        waitingForNextGame: false,
        disconnectedAt: null
      },
      {
        id: "t5",
        token: "t6",
        name: "Cy",
        avatar: "drop",
        crowns: 0,
        order: 2,
        connected: true,
        waitingForNextGame: false,
        disconnectedAt: null
      }
    ],
    orderSeq: 3,
    vipId: "t1",
    locked: false,
    selectedGameId: "imposter",
    lobbyScreen: "join",
    phase: "starting",
    packCatalog: [
      {
        id: "starter",
        name: "Starter",
        kind: "word-pairs",
        rating: "family",
        language: "en",
        itemCount: 2
      }
    ],
    packEnabled: {
      starter: true
    },
    lastResult: null,
    game: null,
    pending: {
      gameId: "imposter",
      playerIds: [
        "t1",
        "t3",
        "t5"
      ],
      startedAt: 1700000000000
    },
    hostConnected: true,
    emptySince: null,
    sharedScreen: true,
    contentLanguage: "en",
    usedItemIds: {},
    options: {
      length: "standard",
      pace: "normal"
    }
  }),
};
