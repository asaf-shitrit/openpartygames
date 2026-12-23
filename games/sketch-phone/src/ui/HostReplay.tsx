// The TV's replay: the chain so far across the top, and under it the last two links, what the
// chain said and what came of it.
import { Fragment } from "react";
import type { CSSProperties } from "react";
import type { PlayerId, PlayerSummary } from "@opg/protocol";
import { Avatar, Icon, Timer } from "@opg/ui";
import type { ServerClock } from "@opg/ui";
import { format, useLocale } from "@opg/i18n";
import type { Dictionary } from "@opg/i18n";
import type { SketchLinkView } from "../state";
import { avatarOf, linkLabel, nameOf } from "./common";
import { BODY, TV_RULE_GAP } from "./host-section";
import type { SectionProps } from "./host-section";
import { LinkName, TapedDrawing, WordsSheet } from "./pieces";

const DRAWING_SIZE = 520;

const CHIP: CSSProperties = {
  flex: "1 1 0",
  minWidth: 0,
  height: 116,
  boxSizing: "border-box",
  display: "flex",
  flexDirection: "column",
  alignItems: "center",
  justifyContent: "center",
  gap: 4,
  background: "var(--opg-card)",
  border: "4px solid var(--opg-ink)",
  borderRadius: "26px 10px 22px 12px / 12px 22px 10px 26px",
};

const PENDING_CHIP: CSSProperties = {
  ...CHIP,
  background: "rgba(255, 255, 255, 0.6)",
  border: "3px dashed var(--opg-ink-secondary)",
};

/** The chip's name line: the kind of link it holds, then whose it is. */
function ChipName({ name, kind, muted }: { name: string; kind: SketchLinkView["kind"]; muted: boolean }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0 }}>
      <Icon name={kind === "drawing" ? "pencil" : "lines"} size={24} color="var(--opg-ink-secondary)" />
      <div
        style={{
          fontSize: 28,
          fontWeight: 700,
          lineHeight: 1.1,
          textAlign: "center",
          overflowWrap: "anywhere",
          color: muted ? "var(--opg-ink-secondary)" : "var(--opg-ink)",
        }}
      >
        {name}
      </div>
    </div>
  );
}

/** One link of the chain as the room has it: who made it and what it holds. */
function ChainChip({
  link,
  players,
  current,
  t,
}: {
  link: SketchLinkView;
  players: PlayerSummary[];
  current: boolean;
  t: Dictionary;
}) {
  const name = nameOf(players, link.authorId, t.common.someone);
  return (
    <div
      style={
        current
          ? { ...CHIP, background: "var(--opg-highlight-soft)", border: "5px solid var(--opg-marker)" }
          : CHIP
      }
    >
      <Avatar id={avatarOf(players, link.authorId)} size={48} alt={format(t.sketchPhone.avatarAlt, { name })} />
      <ChipName name={name} kind={link.kind} muted={false} />
    </div>
  );
}

/** A link the replay has not reached yet: the room knows only how far the chain goes. */
function PendingChip({ position }: { position: number }) {
  return (
    <div style={PENDING_CHIP}>
      <div style={{ fontSize: 40, fontWeight: 700, color: "var(--opg-ink-secondary)" }}>?</div>
      <div style={{ fontSize: 28, fontWeight: 700, color: "var(--opg-ink-secondary)" }}>{position}</div>
    </div>
  );
}

/** The whole chain above the stage: what the room has seen, and what it still has to come. */
function ChainStrip({
  links,
  linkCount,
  players,
  t,
}: {
  links: SketchLinkView[];
  linkCount: number;
  players: PlayerSummary[];
  t: Dictionary;
}) {
  const positions = Array.from({ length: linkCount }, (_, index) => index);
  return (
    <div style={{ display: "flex", alignItems: "stretch", gap: 14, flex: "1 1 auto", minWidth: 0 }}>
      {positions.map((index) => {
        const link = links[index];
        return link === undefined ? (
          <PendingChip key={`pending-${index}`} position={index + 1} />
        ) : (
          <ChainChip key={link.id} link={link} players={players} current={index === links.length - 1} t={t} />
        );
      })}
    </div>
  );
}

/** What the words became: a red arrow drawn by hand, pointing the way the page reads. */
function BecameArrow() {
  return (
    <svg
      aria-hidden="true"
      data-icon="arrow-right"
      width={110}
      height={110}
      viewBox="0 0 24 24"
      fill="none"
      stroke="var(--opg-marker)"
      strokeWidth={2.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      style={{ flexShrink: 0 }}
    >
      <path d="M3 12c5-3 11-3 17 0M15 7l5 5-5 5" />
    </svg>
  );
}

/** One link at the size the room reads it: words on notebook paper, a drawing taped up. */
function StageLink({ link, players, clock }: { link: SketchLinkView; players: PlayerSummary[]; clock: ServerClock }) {
  const { t } = useLocale();
  if (link.doodle === null) {
    return (
      <WordsSheet
        text={link.text}
        fontSize={56}
        ruleGap={TV_RULE_GAP}
        tilt={-1.2}
        style={{ width: 640, gap: 18, paddingBlock: 36, paddingInlineEnd: 40 }}
      >
        <LinkName link={link} players={players} avatar={60} fontSize={32} color="var(--opg-ink-secondary)" />
      </WordsSheet>
    );
  }
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 14 }}>
      <TapedDrawing
        doodle={link.doodle}
        label={linkLabel(t, link.kind, nameOf(players, link.authorId, t.common.someone))}
        clock={clock}
        size={DRAWING_SIZE}
        tilt={1}
        border={5}
        tape={{ width: 200, height: 44 }}
      />
      <LinkName link={link} players={players} avatar={56} fontSize={36} />
    </div>
  );
}

/** Whose turn it is to move the chain on: the design puts the Next button in one person's hand. */
function PresenterLine({ id, players, t }: { id: PlayerId | null; players: PlayerSummary[]; t: Dictionary }) {
  const name = id === null ? t.common.someone : nameOf(players, id, t.common.someone);
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        gap: 14,
        fontSize: 30,
        fontWeight: 700,
        color: "var(--opg-ink-secondary)",
      }}
    >
      <Avatar id={id === null ? null : avatarOf(players, id)} size={44} alt={format(t.sketchPhone.avatarAlt, { name })} />
      <div>{format(t.sketchPhone.hasNextButton, { name })}</div>
    </div>
  );
}

export function ReplayStage({ view, players, deadline, clock, timerStartedAt }: SectionProps) {
  const { t } = useLocale();
  const links = view.links ?? [];
  return (
    <div style={{ ...BODY, alignItems: "stretch", gap: 18 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 24, minWidth: 0 }}>
        <ChainStrip links={links} linkCount={view.linkCount} players={players} t={t} />
        <Timer deadline={deadline} clock={clock} size={130} startedAt={timerStartedAt} ticks />
      </div>
      <div style={{ flex: "1 1 auto", minHeight: 0, display: "flex", alignItems: "center", justifyContent: "center", gap: 48 }}>
        {links.slice(-2).map((link, index) => (
          <Fragment key={link.id}>
            {index > 0 ? <BecameArrow /> : null}
            <StageLink link={link} players={players} clock={clock} />
          </Fragment>
        ))}
      </div>
      <PresenterLine id={view.presenterId} players={players} t={t} />
    </div>
  );
}
