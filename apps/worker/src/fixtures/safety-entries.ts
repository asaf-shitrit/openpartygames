// Every shipped game's entry in the shared safety suite (@opg/sdk/safety), in the order of GAMES.
// A file of its own, so the suite can load it, and every game with it, more than once.
import { doodleBluffSafety } from "@opg/game-doodle-bluff/safety";
import { imposterSafety } from "@opg/game-imposter/safety";
import { mostLikelyToSafety } from "@opg/game-most-likely-to/safety";
import { realOrNahSafety } from "@opg/game-real-or-nah/safety";
import { sketchPhoneSafety } from "@opg/game-sketch-phone/safety";
import type { AnyGameSafety } from "@opg/sdk/safety";

export const SAFETY: AnyGameSafety[] = [imposterSafety, realOrNahSafety, mostLikelyToSafety, doodleBluffSafety, sketchPhoneSafety];
