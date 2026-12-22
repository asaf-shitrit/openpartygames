// Doodle Bluff game UI: TV Host and Phone screens.
import type { GameUi } from "@opg/ui";
import type { DoodleAction, DoodleHostView, DoodlePlayerView } from "../state";
import { doodleBluffAwardCopy } from "./award-copy";
import { Host } from "./Host";
import { Phone } from "./Phone";
import { Watch } from "./Watch";

export const doodleBluffUi: GameUi<DoodleHostView, DoodlePlayerView, DoodleAction> = {
  Host,
  Phone,
  Watch,
  awardCopy: doodleBluffAwardCopy,
};
