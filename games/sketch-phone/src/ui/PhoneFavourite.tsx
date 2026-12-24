// The favourite on a phone: the winning link on a yellow card, how everyone else did, and what
// the player's own link earned.
import type { ReactNode } from "react";
import type { PlayerId, PlayerSummary } from "@opg/protocol";
import { Button, Card, Icon, KeepsakeLabel, useKeepsake } from "@opg/ui";
import type { ServerClock } from "@opg/ui";
import { format, useLocale } from "@opg/i18n";
import type { Dictionary } from "@opg/i18n";
import type { SketchLinkView, SketchPlayerView } from "../state";
import { POINTS_PER_VOTE } from "../state";
import { linkLabel, nameOf } from "./common";
import { runnersUp, votesLabel } from "./favourite";
import type { Tally } from "./favourite";
import { chainKeepsake } from "./keepsake";
import { BOTTOM, COLUMN, drawingWidth } from "./phone-body";
import type { BodyProps } from "./phone-body";
import { NoteBar, SectionLabel } from "./phone-pieces";
import { DrawingFrame, Faces, FavouriteStamp, LinkName, WordsSheet } from "./pieces";

const MOST_ROWS = 3;

/** What showing the winner takes. The host view has it too, for someone watching from outside the game. */
type FavouriteView = Pick<SketchPlayerView, "links" | "voteCounts" | "favouriteId" | "favouriteVoterIds">;

function WinningLink({ link, players, clock }: { link: SketchLinkView; players: PlayerSummary[]; clock: ServerClock }) {
  const { t } = useLocale();
  if (link.doodle === null) {
    return <WordsSheet text={link.text} fontSize={22} tilt={0.8} style={{ width: "100%", paddingBlock: 20, paddingInlineEnd: 14 }} />;
  }
  const label = linkLabel(t, link.kind, nameOf(players, link.authorId, t.common.someone));
  return <DrawingFrame doodle={link.doodle} label={label} clock={clock} size={200} width={drawingWidth(200, 120, 600)} tilt={0.8} />;
}

/** Whose link won, what it pays, and who voted for it. */
function Winner({ link, view, players, clock }: {
  link: SketchLinkView;
  view: FavouriteView;
  players: PlayerSummary[];
  clock: ServerClock;
}) {
  const { t } = useLocale();
  const votes = view.voteCounts?.[link.id] ?? 0;
  return (
    <>
      <WinningLink link={link} players={players} clock={clock} />
      <LinkName link={link} players={players} avatar={32} fontSize={21} />
      <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", gap: 10, fontSize: 19, fontWeight: 700 }}>
        <span>{votesLabel(t, votes)}</span>
        <span>{format(t.sketchPhone.pointsAwarded, { points: votes * POINTS_PER_VOTE })}</span>
      </div>
      <Faces ids={view.favouriteVoterIds} players={players} size={30} />
    </>
  );
}

function FavouriteCard({ view, players, clock }: { view: FavouriteView; players: PlayerSummary[]; clock: ServerClock }) {
  const { t } = useLocale();
  const favourite = view.links?.find((link) => link.id === view.favouriteId);
  return (
    <Card
      tilt={-1}
      background="var(--opg-highlight-soft)"
      style={{ marginTop: 22, padding: "0 18px 16px", display: "flex", flexDirection: "column", alignItems: "center", gap: 10 }}
    >
      <FavouriteStamp size={34} lift={28} level={1} />
      {favourite === undefined ? (
        <div style={{ fontSize: 19, fontWeight: 700 }}>{t.sketchPhone.noFavourite}</div>
      ) : (
        <Winner link={favourite} view={view} players={players} clock={clock} />
      )}
    </Card>
  );
}

function EveryoneElse({ tallies, players, you }: { tallies: readonly Tally[]; players: PlayerSummary[]; you: PlayerId }) {
  const { t } = useLocale();
  if (tallies.length === 0) return null;
  return (
    <>
      <SectionLabel>{t.sketchPhone.everyoneElse}</SectionLabel>
      <Card variant="M" style={{ padding: "0 14px" }}>
        {tallies.map(({ link, votes }, index) => (
          <div
            key={link.id}
            style={{
              minHeight: 46,
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 10,
              borderTop: index === 0 ? undefined : "2px dashed var(--opg-muted)",
              fontSize: 17,
              fontWeight: 700,
            }}
          >
            <LinkName link={link} players={players} avatar={28} fontSize={17} you={you} />
            <span style={{ flexShrink: 0 }}>{votesLabel(t, votes)}</span>
          </div>
        ))}
      </Card>
    </>
  );
}

/** The viewer's own link's tally, or null when nobody voted for it. */
function yourLineOf(t: Dictionary, mine: SketchLinkView | undefined, votes: number): string | null {
  if (mine === undefined || votes === 0) return null;
  return format(mine.kind === "drawing" ? t.sketchPhone.yourDrawingVotes : t.sketchPhone.yourWordsVotes, {
    votes: votesLabel(t, votes),
    points: votes * POINTS_PER_VOTE,
  });
}

/** The winner and the runners-up, which are the same for everyone. */
export function FavouriteBoard({ view, players, clock, you, children }: {
  view: FavouriteView;
  players: PlayerSummary[];
  clock: ServerClock;
  you: PlayerId;
  /** Right under the winner, where it is on screen without scrolling. */
  children?: ReactNode;
}) {
  const others = runnersUp(view.links ?? [], view.voteCounts ?? {}, view.favouriteId).slice(0, MOST_ROWS);
  return (
    <>
      <FavouriteCard view={view} players={players} clock={clock} />
      {children}
      <EveryoneElse tallies={others} players={players} you={you} />
    </>
  );
}

/** Saves the whole chain as one picture. Only here, where every link of it has been shown. */
function SaveChainButton({ view, players }: { view: SketchPlayerView; players: PlayerSummary[] }) {
  const { t, dir } = useLocale();
  const saver = useKeepsake();
  const links = view.links ?? [];
  const chain = `chain-${view.chainNumber}`;
  return (
    <Button
      fullWidth
      variant="secondary"
      onClick={() =>
        saver.save(chain, chainKeepsake({ links, ownerId: view.ownerId, players, t, dir }), `sketch-phone-${chain}.png`)
      }
    >
      <KeepsakeLabel status={saver.statusOf(chain)} idle={t.sketchPhone.saveChain} />
    </Button>
  );
}

export function FavouriteStage({ view, room, players, clock }: BodyProps) {
  const { t } = useLocale();
  const mine = view.links?.find((link) => link.authorId === room.you);
  const yourLine = yourLineOf(t, mine, view.myLinkVotes);
  return (
    <div style={COLUMN}>
      <FavouriteBoard view={view} players={players} clock={clock} you={room.you}>
        <SaveChainButton view={view} players={players} />
      </FavouriteBoard>
      {yourLine === null ? null : (
        <div style={BOTTOM}>
          <NoteBar icon={<Icon name="check" size={26} />}>{yourLine}</NoteBar>
        </div>
      )}
    </div>
  );
}
