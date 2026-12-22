// Real or Nah game UI: host stage + phone controller.
import type { GameUi } from "@opg/ui";
import type { RonAction, RonHostView, RonPlayerView } from "../types";
import { Host } from "./Host";
import { Phone } from "./Phone";
import { Watch } from "./Watch";
import { realOrNahAwardCopy } from "./award-copy";

export const realOrNahUi: GameUi<RonHostView, RonPlayerView, RonAction> = {
  Host,
  Phone,
  Watch,
  awardCopy: realOrNahAwardCopy,
};

export { realOrNahPreviews } from "./preview";
export type { RonAction, RonHostView, RonPlayerView } from "../types";
