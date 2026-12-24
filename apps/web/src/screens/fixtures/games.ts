// Every registered game's rules, with every phase they (and so the game's stage) can be in. The web
// app itself never loads a game's rules, only its views and screens, so its registry cannot supply
// them and the gallery and the tests share this list. `games.test.tsx` fails when it and the
// registry disagree.
import { doodleBluff } from "@opg/game-doodle-bluff";
import { doodlePhaseSchema } from "@opg/game-doodle-bluff/views";
import { imposter } from "@opg/game-imposter";
import { imposterPhaseSchema } from "@opg/game-imposter/views";
import { mostLikelyTo } from "@opg/game-most-likely-to";
import { mltPhaseSchema } from "@opg/game-most-likely-to/views";
import { realOrNah } from "@opg/game-real-or-nah";
import { ronPhaseSchema } from "@opg/game-real-or-nah/views";
import { sketchPhone } from "@opg/game-sketch-phone";
import { sketchPhaseSchema } from "@opg/game-sketch-phone/views";

export const REGISTERED_GAMES = [
  { definition: imposter, phases: imposterPhaseSchema.options },
  { definition: realOrNah, phases: ronPhaseSchema.options },
  { definition: mostLikelyTo, phases: mltPhaseSchema.options },
  { definition: sketchPhone, phases: sketchPhaseSchema.options },
  { definition: doodleBluff, phases: doodlePhaseSchema.options },
];
