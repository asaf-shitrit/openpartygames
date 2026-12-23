// Shared bits for the Most Likely To host and phone screens.
import type { AvatarId, PlayerId, PlayerSummary } from "@opg/protocol";
import { fitTextSize, Highlight, Marker } from "@opg/ui";
import type { MarkerProps } from "@opg/ui";
import { useLocale } from "@opg/i18n";

/** Looks a player up in the room roster; null for a kicked or unknown id. */
export function findPlayer(
  players: readonly PlayerSummary[],
  id: PlayerId | null,
): PlayerSummary | null {
  if (id === null) return null;
  return players.find((player) => player.id === id) ?? null;
}

/** Display name, or `someone` for a player who left (never a raw id). */
export function nameOf(
  players: readonly PlayerSummary[],
  id: PlayerId | null,
  someone: string,
): string {
  return findPlayer(players, id)?.name ?? someone;
}

export function avatarOf(
  players: readonly PlayerSummary[],
  id: PlayerId | null,
): AvatarId | null {
  return findPlayer(players, id)?.avatar ?? null;
}

/** The level of the phone's own title: h1 alone, h2 under a no-TV room's staged prompt (the h1). */
export function controlsHeadingLevel(staged: boolean): 1 | 2 {
  return staged ? 2 : 1;
}

export interface PromptLineProps {
  prompt: string;
  /** Font size in px for the whole line. */
  size: number;
  /** Renders a real heading of this level instead of a paragraph: the prompt is the screen's title. */
  level?: MarkerProps["level"];
}

/** "Who's most likely to <prompt>?", with the prompt highlighted. */
export function PromptLine({ prompt, size, level }: PromptLineProps) {
  const { t } = useLocale();
  const Tag = level === undefined ? "p" : (`h${level}` as const);
  return (
    <Tag style={{ margin: 0, fontSize: size, lineHeight: 1.25, fontWeight: 700 }}>
      {t.mostLikelyTo.promptPrefix}{" "}
      {/* The "?" lives inside the inline-block highlight: outside it, a line break is allowed
          between the box and the "?", which stranded it on a line of its own. */}
      <Highlight style={{ padding: "0 4px" }}>{prompt}
        <span>?</span>
      </Highlight>
    </Tag>
  );
}

/**
 * The same sentence as the title of a card, in marker with no highlight. The kit's highlight is
 * one swipe behind a whole box, so on a prompt that wraps (every phone, and most TV cards) it
 * runs past the words of the last line.
 */
export function PromptTitle({ prompt, size, level }: PromptLineProps) {
  const { t } = useLocale();
  return (
    <Marker size={size} level={level} style={{ lineHeight: 1.2 }}>
      {t.mostLikelyTo.promptPrefix}{" "}
      <span>{prompt}
        <span>?</span>
      </span>
    </Marker>
  );
}

/** Above this many players the TV tiles are narrow enough to need smaller type and avatars. */
const ROOMY_TV_TILES = 6;
/** What is left inside a tile of the full-width row once its border and padding are taken off. */
const TV_ROW_WIDTH = 1776;
const TV_TILE_GAP = 28;
const TV_TILE_INSET = 32;

export function isCompactRow(playerCount: number): boolean {
  return playerCount > ROOMY_TV_TILES;
}

/** The largest name size, down to the TV's 28px floor, that keeps each word inside its tile. */
export function tileNameSize(name: string, playerCount: number): number {
  const count = Math.max(playerCount, 1);
  const widthPx = (TV_ROW_WIDTH - TV_TILE_GAP * (count - 1)) / count - TV_TILE_INSET;
  return fitTextSize(name, { max: 38, min: 28, widthPx, advance: 0.6 });
}
