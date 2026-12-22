// Shared bits for the Doodle Bluff host and phone screens.
import { createContext, useContext } from "react";
import type { AvatarId, PlayerId, PlayerSummary } from "@opg/protocol";
import { Marker } from "@opg/ui";
import type { MarkerProps } from "@opg/ui";
import { format, pickPluralByCount } from "@opg/i18n";
import type { Dictionary } from "@opg/i18n";
import type { DoodleGalleryEntry } from "../state";

/**
 * The heading level the phone's own controls take. A room with a shared screen has nothing
 * above them, so their title is the screen's h1. A no-TV room stages the room's title (the
 * same words the TV shows) above the controls; that is the h1 and the controls' title sits
 * one level under it.
 */
const ControlsLevel = createContext<1 | 2>(1);
export const ControlsLevelProvider = ControlsLevel.Provider;

/** A `Marker` heading at the level the surrounding phone screen leaves for its controls. */
export function ControlsMarker(props: Omit<MarkerProps, "level">) {
  const level = useContext(ControlsLevel);
  return <Marker {...props} level={level} />;
}

/** The same heading in the body face, for one that is content: a prompt to draw. */
export function ControlsHeading({ children }: { children: string }) {
  const Tag = `h${useContext(ControlsLevel)}` as const;
  return (
    <Tag dir="auto" style={{ margin: 0, fontSize: 20, fontWeight: 700, lineHeight: 1.15, overflowWrap: "anywhere" }}>
      {children}
    </Tag>
  );
}

/** True on a no-TV phone, where the room's stage sits above the controls and takes height. */
export function useStaged(): boolean {
  return useContext(ControlsLevel) === 2;
}

/** Looks a player up in the room roster; null for a kicked or unknown id. */
export function findPlayer(
  players: readonly PlayerSummary[],
  id: PlayerId | null,
): PlayerSummary | null {
  if (id === null) return null;
  return players.find((player) => player.id === id) ?? null;
}

/** Display name, or `t.common.someone` for a player who left (never a raw id). */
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

/**
 * What a screen reader says where a drawing is. Nobody can describe a freehand doodle, so
 * this names whose it is — which is the part that carries meaning in this game anyway.
 */
export function drawingLabel(t: Dictionary, name: string): string {
  return format(t.doodleBluff.drawingLabel, { name });
}

/** How a gallery drawing did: how many found its real title, or that it never came up. */
export function shownLabel(t: Dictionary, entry: DoodleGalleryEntry): string {
  if (!entry.shown) return t.doodleBluff.neverShown;
  const count = entry.foundByCount ?? 0;
  return format(pickPluralByCount(count, t.doodleBluff.foundByPlayers), { count });
}
