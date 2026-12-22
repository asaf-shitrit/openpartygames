// Picking a favourite: every link of the chain, the player's own one greyed out, then Lock in.
import { useState } from "react";
import type { CSSProperties } from "react";
import type { PlayerSummary } from "@opg/protocol";
import { Button, Icon, PRESSABLE_CLASS } from "@opg/ui";
import type { ServerClock } from "@opg/ui";
import { useLocale } from "@opg/i18n";
import type { SketchPlayerOption } from "../state";
import { linkLabel, nameOf } from "./common";
import { COLUMN } from "./phone-body";
import type { BodyProps } from "./phone-body";
import { ProgressStrip } from "./phone-pieces";
import { DrawingFrame, LinkName, TaskHeading } from "./pieces";

/** The row's shell: a picked link turns yellow with a heavier edge, the player's own is faded. */
function rowStyle(selected: boolean, mine: boolean): CSSProperties {
  return {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    width: "100%",
    minHeight: 64,
    textAlign: "start",
    padding: "10px 14px",
    background: selected ? "var(--opg-highlight-soft)" : "var(--opg-card)",
    border: `${selected ? 4 : 3}px solid var(--opg-ink)`,
    borderRadius: "var(--opg-radius-button)",
    opacity: mine ? 0.7 : 1,
  };
}

/** "Yours" or "Picked", so neither state is told by colour alone. */
function RowTag({ selected, mine }: { selected: boolean; mine: boolean }) {
  const { t } = useLocale();
  if (mine) return <span style={{ flexShrink: 0, fontSize: 16, fontWeight: 700 }}>{t.sketchPhone.yours}</span>;
  if (!selected) return null;
  return (
    <span style={{ flexShrink: 0, display: "inline-flex", alignItems: "center", gap: 6, fontSize: 16, fontWeight: 700 }}>
      <Icon name="check" size={22} color="var(--opg-marker)" />
      {t.sketchPhone.picked}
    </span>
  );
}

function OptionRow({ option, players, selected, locked, onPick, clock }: {
  option: SketchPlayerOption;
  players: PlayerSummary[];
  selected: boolean;
  locked: boolean;
  onPick: () => void;
  clock: ServerClock;
}) {
  const { t } = useLocale();
  return (
    <button
      type="button"
      className={`opg-reset ${PRESSABLE_CLASS}`}
      aria-pressed={selected}
      disabled={option.mine || locked}
      onClick={onPick}
      style={rowStyle(selected, option.mine)}
    >
      <div style={{ flex: "1 1 0", minWidth: 0, display: "flex", flexDirection: "column", gap: 6 }}>
        <LinkName
          link={option}
          players={players}
          avatar={28}
          fontSize={16}
          color="var(--opg-ink-secondary)"
          you={option.mine ? option.authorId : undefined}
        />
        {option.doodle === null ? (
          <div style={{ fontSize: 19, fontWeight: 700, lineHeight: 1.3, overflowWrap: "anywhere" }}>{option.text}</div>
        ) : (
          <DrawingFrame
            doodle={option.doodle}
            label={linkLabel(t, option.kind, nameOf(players, option.authorId, t.common.someone))}
            clock={clock}
            size={96}
            border={3}
          />
        )}
      </div>
      <RowTag selected={selected} mine={option.mine} />
    </button>
  );
}

function LockInButton({ selected, locked, onLock }: { selected: string | null; locked: boolean; onLock: (linkId: string) => void }) {
  const { t } = useLocale();
  return (
    <Button
      fullWidth
      size="lg"
      disabled={locked || selected === null}
      onClick={() => {
        if (selected !== null) onLock(selected);
      }}
    >
      {locked ? t.sketchPhone.picked : t.sketchPhone.lockIn}
    </Button>
  );
}

export function VoteStage({ view, players, clock, send, noTv }: BodyProps) {
  const { t } = useLocale();
  const [selected, setSelected] = useState<string | null>(null);
  const picked = view.myVote ?? selected;
  const locked = view.myVote !== null;
  return (
    <div style={{ ...COLUMN, gap: 12 }}>
      {noTv ? <ProgressStrip ids={view.playerIds} doneIds={view.votedIds} players={players} /> : null}
      <TaskHeading size={26}>{t.sketchPhone.pickFavouritePhone}</TaskHeading>
      <div style={{ fontSize: 17, lineHeight: 1.4, color: "var(--opg-ink-secondary)" }}>{t.sketchPhone.voteHint}</div>
      {(view.options ?? []).map((option) => (
        <OptionRow
          key={option.id}
          option={option}
          players={players}
          selected={picked === option.id}
          locked={locked}
          onPick={() => setSelected(option.id)}
          clock={clock}
        />
      ))}
      <LockInButton selected={selected} locked={locked} onLock={(linkId) => send({ type: "vote", linkId })} />
    </div>
  );
}
