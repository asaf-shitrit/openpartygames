// What each game's packs put in front of a player, and how its screens draw it. Two suites hold the
// worst-case fixtures to the packs with it: scripts/content-stress.test.ts by character count, and
// e2e/layout/content-width.spec.ts by rendered width.
//
// The games come from the Worker's registry, and so does the kind of content each one deals, so a
// new game fails both suites until it has an entry here. A game's packs are found by that kind, not
// by a folder of its own name: Sketch Phone deals from Doodle Bluff's drawing prompts.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { GAMES } from "../apps/worker/src/games";
import { STRESS_TEXT as doodleBluffStress } from "../games/doodle-bluff/src/ui/preview";
import { STRESS_TEXT as imposterStress } from "../games/imposter/src/ui/preview";
import { STRESS_TEXT as mostLikelyToStress } from "../games/most-likely-to/src/ui/preview";
import { STRESS_TEXT as realOrNahStress } from "../games/real-or-nah/src/ui/preview";
import { STRESS_TEXT as sketchPhoneStress } from "../games/sketch-phone/src/ui/preview";
import { KIND_BY_FOLDER } from "./pack-rules.mjs";

const PACKS_DIR = fileURLToPath(new URL("../packs", import.meta.url));

/** The fields a pack item can carry, across every content kind. */
interface PackItem {
  crew?: string;
  decoy?: string;
  prompt?: string;
  answer?: string;
  alternates?: string[];
  decoys?: string[];
  houseTitles?: string[];
}

interface PackFile {
  language?: string;
  items?: PackItem[];
}

/** How a game shows its packs' words. */
interface ContentRule {
  /** The longest content string the game's preview fixtures carry. */
  stress: string;
  /** The face `stress` (and every field below) renders in on a real screen. */
  face: "body" | "marker";
  /**
   * "word": compare by the longest whitespace-separated word, which is all fitTextSize
   * (packages/ui/src/text-fit.ts) sizes from. "value": compare by the whole string, which is what a
   * fixed-size wrapped field renders as a unit.
   */
  metric: "word" | "value";
  /** The strings in one item that a player actually reads. Ids and sources are not shown. */
  visibleTexts: (item: PackItem) => Array<string | undefined>;
}

// Every field here renders as plain body copy (Atkinson Hyperlegible) EXCEPT two. Most Likely
// To's prompt is a card title in Permanent Marker (PromptTitle in
// games/most-likely-to/src/ui/common.tsx) on every screen but the TV reveal. And imposter's
// crew/decoy: those are the secret word, shown through WordCardFront in the Permanent Marker
// face via fitTextSize (games/imposter/src/ui/Phone.tsx), so they are measured in that face.
const RULES = new Map<string, ContentRule>([
  [
    "imposter",
    {
      stress: imposterStress,
      face: "marker",
      metric: "word",
      visibleTexts: (item) => [item.crew, item.decoy],
    },
  ],
  [
    "real-or-nah",
    {
      stress: realOrNahStress,
      face: "body",
      metric: "value",
      visibleTexts: (item) => [
        item.prompt,
        item.answer,
        ...(item.alternates ?? []),
        ...(item.decoys ?? []),
      ],
    },
  ],
  [
    "most-likely-to",
    {
      stress: mostLikelyToStress,
      face: "marker",
      metric: "value",
      visibleTexts: (item) => [item.prompt],
    },
  ],
  [
    "doodle-bluff",
    {
      stress: doodleBluffStress,
      face: "body",
      metric: "value",
      visibleTexts: (item) => [item.prompt, ...(item.houseTitles ?? [])],
    },
  ],
  [
    "sketch-phone",
    {
      stress: sketchPhoneStress,
      face: "body",
      metric: "value",
      // It offers the prompts as phrases to start from. The house titles are Doodle Bluff's alone.
      visibleTexts: (item) => [item.prompt],
    },
  ],
]);

export interface GameContent extends ContentRule {
  id: string;
  /** The folder under packs/ that holds what the game deals. */
  folder: string;
}

function contentOf(id: string, kind: string): GameContent {
  const rule = RULES.get(id);
  if (rule === undefined) throw new Error(`Add ${id} to RULES in scripts/pack-content.ts: nothing holds its STRESS_TEXT to its packs.`);
  const folder = Object.entries(KIND_BY_FOLDER).find(([, each]) => each === kind)?.[0];
  if (folder === undefined) throw new Error(`No folder under packs/ holds "${kind}", which ${id} deals.`);
  return { ...rule, id, folder };
}

/** Every game the Worker serves, in registry order. */
export const GAME_CONTENT: GameContent[] = GAMES.map((game) => contentOf(game.id, game.contentKind));

/** One string a pack ships. */
export interface PackText {
  /** The full pack value, for the failure message. */
  text: string;
  /** What is actually measured: `text` itself, or its longest word, per the game's metric. */
  measured: string;
  file: string;
  language: string | undefined;
}

/** The longest whitespace-separated run of characters in `text`, itself if there is no space. */
function longestWord(text: string): string {
  let longest = "";
  for (const word of text.trim().split(/\s+/)) {
    if (word.length > longest.length) longest = word;
  }
  return longest;
}

/** What a game's metric measures of a string: the whole value, or just its longest word. */
export function measuredText(text: string, game: GameContent): string {
  return game.metric === "word" ? longestWord(text) : text;
}

function readPack(file: string): PackFile {
  // SAFETY: pnpm validate:packs gates every pack in this directory against the content schema,
  // and runs ahead of the tests, so a pack on disk already matches this shape. Every field read
  // from it here is optional, so a pack that somehow did not would read as empty, never crash.
  const pack: PackFile = JSON.parse(fs.readFileSync(file, "utf8"));
  return pack;
}

/** Every string a game's packs put in front of a player. */
export function packTexts(game: GameContent): PackText[] {
  const dir = path.join(PACKS_DIR, game.folder);
  const files = fs.readdirSync(dir).filter((file) => file.endsWith(".json"));
  return files.flatMap((file) => {
    const { language, items = [] } = readPack(path.join(dir, file));
    return items
      .flatMap((item) => game.visibleTexts(item))
      .filter((text) => text !== undefined && text !== "")
      .map((text) => ({ text, measured: measuredText(text, game), file, language }));
  });
}
