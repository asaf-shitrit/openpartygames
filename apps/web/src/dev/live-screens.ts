// The live screens built from a game's own TV fixtures: what a mid-game joiner sees during a
// reveal, and a TV with reactions on it. Each names the TV preview it is made from, so it shows
// what that TV shows and grows with it.

export interface LiveScreenSpec {
  appId: string;
  label: string;
  surface: "host" | "phone";
  gameId: string;
  /** The label of the game's TV preview. */
  from: string;
}

function waiting(appId: string, label: string, gameId: string, from: string): LiveScreenSpec {
  return { appId, label: `Phone: waiting, live ${label}`, surface: "phone", gameId, from };
}

export const LIVE_SCREENS: readonly LiveScreenSpec[] = [
  waiting("live-imposter", "Imposter reveal", "imposter", "Host: reveal wrong"),
  waiting("live-imposter-result", "Imposter result", "imposter", "Host: result caught got it"),
  waiting(
    "live-imposter-worst",
    "Imposter reveal, worst case",
    "imposter",
    "Host: worst case, reveal wrong (7 votes on the first of 8 players)",
  ),
  waiting(
    "live-imposter-result-worst",
    "Imposter result, worst case",
    "imposter",
    "Host: worst case, result (8 players, 40-letter guess)",
  ),
  waiting("live-most-likely-to", "Most Likely To reveal", "most-likely-to", "Host: reveal picked"),
  waiting(
    "live-most-likely-to-worst",
    "Most Likely To reveal, worst case",
    "most-likely-to",
    "Host: worst case, reveal (8 long names, longest prompt)",
  ),
  waiting("live-doodle-bluff", "Doodle Bluff reveal", "doodle-bluff", "Host: reveal found"),
  waiting("live-doodle-bluff-gallery", "Doodle Bluff gallery", "doodle-bluff", "Host: gallery"),
  waiting(
    "live-doodle-bluff-worst",
    "Doodle Bluff reveal, worst case",
    "doodle-bluff",
    "Host: worst case, reveal (7 long titles, house title)",
  ),
  waiting(
    "live-doodle-bluff-gallery-worst",
    "Doodle Bluff gallery, worst case",
    "doodle-bluff",
    "Host: worst case, gallery (16 drawings, long titles)",
  ),
  waiting("live-real-or-nah", "Real or Nah reveal", "real-or-nah", "Host: reveal with a house lie"),
  waiting("live-real-or-nah-duds", "Real or Nah reveal, nobody fooled", "real-or-nah", "Host: reveal, 0 foolers (duds only)"),
  waiting(
    "live-real-or-nah-worst",
    "Real or Nah reveal, worst case",
    "real-or-nah",
    "Host: worst case, reveal (40-char lie, 13-char answer, 8 long names)",
  ),
  waiting(
    "live-real-or-nah-worst-finders",
    "Real or Nah reveal, worst case (8 finders)",
    "real-or-nah",
    "Host: worst case, reveal table (8 duds, 8 finders, 40-char lies)",
  ),
  waiting("live-sketch-phone", "Sketch Phone replay", "sketch-phone", "Host: replay"),
  waiting("live-sketch-phone-favourite", "Sketch Phone favourite", "sketch-phone", "Host: favourite"),
  {
    appId: "tv-reactions",
    label: "TV: reactions on a reveal",
    surface: "host",
    gameId: "imposter",
    from: "Host: reveal",
  },
  {
    appId: "tv-reactions-worst",
    label: "TV: reactions on a reveal, worst case (longest game name, four at once)",
    surface: "host",
    gameId: "most-likely-to",
    from: "Host: worst case, reveal (8 long names, longest prompt)",
  },
];
