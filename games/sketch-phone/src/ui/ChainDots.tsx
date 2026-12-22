// The chain as a row of faces on a phone: the links shown so far, the one on show ringed in red,
// and a "?" for each still to come.
import type { PlayerSummary } from "@opg/protocol";
import { Avatar } from "@opg/ui";
import { format, useLocale } from "@opg/i18n";
import type { SketchLinkView } from "../state";
import { avatarOf, nameOf } from "./common";

/** One dot of the chain strip: whose link it is, the shown one ringed, the ones to come dashed. */
function StripDot({ link, current, players }: { link: SketchLinkView | undefined; current: boolean; players: PlayerSummary[] }) {
  const { t } = useLocale();
  const dotBox = {
    width: 40,
    height: 40,
    boxSizing: "border-box" as const,
    borderRadius: "50%",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
  };
  if (link === undefined) {
    return (
      <div style={{ ...dotBox, border: "3px dashed var(--opg-ink-secondary)", color: "var(--opg-ink-secondary)", fontSize: 18, fontWeight: 700 }}>
        ?
      </div>
    );
  }
  const name = nameOf(players, link.authorId, t.common.someone);
  return (
    <div
      style={{
        ...dotBox,
        border: `${current ? 4 : 3}px solid ${current ? "var(--opg-marker)" : "var(--opg-ink)"}`,
        background: current ? "var(--opg-highlight-soft)" : "var(--opg-card)",
      }}
    >
      <Avatar id={avatarOf(players, link.authorId)} size={28} alt={format(t.sketchPhone.avatarAlt, { name })} />
    </div>
  );
}

/** Every link of the chain in order: the ones shown so far, then a "?" for each still to come. */
export function ChainDots({ links, linkCount, players }: { links: readonly SketchLinkView[]; linkCount: number; players: PlayerSummary[] }) {
  const { t } = useLocale();
  const label = format(t.sketchPhone.linkOf, { current: links.length, count: linkCount });
  const positions = Array.from({ length: Math.max(linkCount, links.length) }, (_, index) => index);
  return (
    <div aria-label={label} style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
      {positions.map((index) => (
        <StripDot key={links[index]?.id ?? `to-come-${index}`} link={links[index]} current={index === links.length - 1} players={players} />
      ))}
    </div>
  );
}
