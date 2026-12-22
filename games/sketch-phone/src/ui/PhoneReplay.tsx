// The replay on a phone. With a TV the presenter's phone is a remote and everybody else's says to
// look up. With no TV each phone is the stage: the link before, a red arrow, and the one on show.
import { Fragment } from "react";
import type { PlayerSummary } from "@opg/protocol";
import { Button, Card, Icon, LinedCard, Marker } from "@opg/ui";
import type { ServerClock } from "@opg/ui";
import { format, useLocale } from "@opg/i18n";
import type { SketchLinkView, SketchPlayerView } from "../state";
import { ChainDots } from "./ChainDots";
import { linkLabel, nameOf } from "./common";
import { MovesOnHint } from "./MovesOnHint";
import { BOTTOM, COLUMN, drawingWidth } from "./phone-body";
import type { BodyProps } from "./phone-body";
import { NoteBar, SectionLabel } from "./phone-pieces";
import { LinkName, PlayerAvatar, TapedDrawing, WordsSheet } from "./pieces";

const TAPE = { width: 120, height: 32 };

function DownArrow() {
  return (
    <svg
      aria-hidden="true"
      width={28}
      height={28}
      viewBox="0 0 24 24"
      fill="none"
      stroke="var(--opg-marker)"
      strokeWidth={3}
      strokeLinecap="round"
      strokeLinejoin="round"
      style={{ alignSelf: "center", flexShrink: 0 }}
    >
      <path d="M12 4v15M6 13l6 6 6-6" />
    </svg>
  );
}

function StageLink({ link, players, clock, first }: {
  link: SketchLinkView;
  players: PlayerSummary[];
  clock: ServerClock;
  first: boolean;
}) {
  const { t } = useLocale();
  if (link.doodle === null) {
    return (
      <WordsSheet text={link.text} fontSize={21} tilt={-0.8} style={{ gap: 8, paddingBlock: 18, paddingInlineEnd: 14 }}>
        <LinkName link={link} players={players} avatar={28} fontSize={16} color="var(--opg-ink-secondary)" />
      </WordsSheet>
    );
  }
  return (
    <div style={{ marginTop: first ? TAPE.height / 2 : 0, display: "flex", flexDirection: "column", alignItems: "center", gap: 8 }}>
      {/* The tape stands proud of the page: on top, it needs room not to cover the faces above. */}
      <TapedDrawing
        doodle={link.doodle}
        label={linkLabel(t, link.kind, nameOf(players, link.authorId, t.common.someone))}
        clock={clock}
        size={280}
        width={drawingWidth(280, 160, 550)}
        tilt={1}
        tape={TAPE}
      />
      <LinkName link={link} players={players} avatar={28} fontSize={18} />
    </div>
  );
}

/**
 * One step of the chain at a time: what it said, and what came of it. The host view carries these
 * too, for someone watching from outside the game.
 */
export function NewestLinks({ view, players, clock }: {
  view: Pick<SketchPlayerView, "links" | "linkCount">;
  players: PlayerSummary[];
  clock: ServerClock;
}) {
  const links = view.links ?? [];
  return (
    <>
      <ChainDots links={links} linkCount={view.linkCount} players={players} />
      {links.slice(-2).map((link, index) => (
        <Fragment key={link.id}>
          {index > 0 ? <DownArrow /> : null}
          <StageLink link={link} players={players} clock={clock} first={index === 0} />
        </Fragment>
      ))}
    </>
  );
}

/** The presenter's phone in a room with a TV: what is up there, and how far the chain has got. */
function RemoteStage({ view, players }: BodyProps) {
  const { t } = useLocale();
  return (
    <>
      <LinedCard tilt={1} style={{ display: "flex", flexDirection: "column", gap: 10, paddingBlock: 24, paddingInlineEnd: 16 }}>
        <Marker size={28} level={1} color="var(--opg-marker)">
          {t.sketchPhone.yourChainOnTv}
        </Marker>
        <div style={{ fontSize: 19, lineHeight: 1.45 }}>{t.sketchPhone.yourChainHint}</div>
      </LinedCard>
      <SectionLabel>{t.sketchPhone.yourChain}</SectionLabel>
      <ChainDots links={view.links ?? []} linkCount={view.linkCount} players={players} />
    </>
  );
}

function PresentStage(props: BodyProps) {
  const { deadline, clock, send, noTv } = props;
  const { t } = useLocale();
  return (
    <div style={{ ...COLUMN, gap: 12 }}>
      {noTv ? <NewestLinks {...props} /> : <RemoteStage {...props} />}
      <div style={{ ...BOTTOM, display: "flex", flexDirection: "column", gap: 12 }}>
        <Button fullWidth size={noTv ? "lg" : "xl"} onClick={() => send({ type: "next-link" })}>
          {t.sketchPhone.nextLink}
          <Icon name="arrow-right" size={22} />
        </Button>
        <MovesOnHint deadline={deadline} clock={clock} />
      </div>
    </div>
  );
}

/** Whose turn it is to move the chain on, for everybody else. */
function PresenterNote({ view, players }: BodyProps) {
  const { t } = useLocale();
  if (view.presenterId === null) return null;
  const name = nameOf(players, view.presenterId, t.common.someone);
  return (
    <NoteBar icon={<PlayerAvatar id={view.presenterId} players={players} size={36} />}>
      {format(t.sketchPhone.hasNextButton, { name })}
    </NoteBar>
  );
}

function WatchStage(props: BodyProps) {
  const { view, deadline, clock, noTv } = props;
  const { t } = useLocale();
  if (!noTv) {
    return (
      <Card tilt={-1} style={{ padding: "18px 20px", display: "flex", flexDirection: "column", gap: 8, textAlign: "center" }}>
        <Marker size={28} level={1}>
          {t.sketchPhone.lookUp}
        </Marker>
        <div style={{ fontSize: 16, color: "var(--opg-ink-secondary)" }}>
          {format(t.sketchPhone.chainOfShort, { current: view.chainNumber, count: view.chainCount })}
        </div>
      </Card>
    );
  }
  return (
    <div style={{ ...COLUMN, gap: 12 }}>
      <NewestLinks {...props} />
      <div style={{ ...BOTTOM, display: "flex", flexDirection: "column", gap: 12 }}>
        <PresenterNote {...props} />
        <MovesOnHint deadline={deadline} clock={clock} />
      </div>
    </div>
  );
}

export function ReplayStage(props: BodyProps) {
  return props.view.isPresenter ? <PresentStage {...props} /> : <WatchStage {...props} />;
}
