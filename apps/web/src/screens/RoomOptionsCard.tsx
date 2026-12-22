// The VIP's two house rules, under the game picker: how many rounds, and how long each one gives
// people. design/PhoneVIPControls.dc.html.
import type { GameSummary, RoomOptions } from "@opg/protocol";
import { Card, Icon, PRESSABLE_CLASS } from "@opg/ui";
import { format, useLocale } from "@opg/i18n";
import type { Dictionary } from "@opg/i18n";
import { useOptimistic } from "./use-optimistic";

interface Choice<T extends string> {
  value: T;
  label: string;
}

/** One of the two answers to a row. The tick and the heavier border carry the state, not the fill. */
function OptionButton({ label, chosen, onChoose }: {
  label: string;
  chosen: boolean;
  onChoose: () => void;
}) {
  return (
    <button
      type="button"
      className={`opg-reset ${PRESSABLE_CLASS}`}
      aria-pressed={chosen}
      onClick={onChoose}
      style={{
        flex: "1 1 auto",
        minHeight: 44,
        padding: "4px 10px",
        display: "flex",
        // Wraps rather than widens: at 200% text the tick and the word share half a phone.
        flexWrap: "wrap",
        alignItems: "center",
        justifyContent: "center",
        gap: 4,
        fontSize: 17,
        fontWeight: 700,
        background: chosen ? "var(--opg-highlight-soft)" : "var(--opg-card)",
        border: chosen ? "4px solid var(--opg-ink)" : "2px solid var(--opg-ink)",
        borderRadius: "var(--opg-radius-button)",
      }}
    >
      {chosen ? <Icon name="check" size={20} color="var(--opg-marker)" /> : null}
      <span>{label}</span>
    </button>
  );
}

function OptionRow<T extends string>({ label, value, choices, onChoose }: {
  label: string;
  value: T;
  choices: readonly Choice<T>[];
  onChoose: (value: T) => void;
}) {
  const [shown, setShown] = useOptimistic(value);
  return (
    <fieldset
      aria-label={label}
      style={{
        // A fieldset's own box: no frame, and free to shrink to the card.
        border: "none",
        margin: 0,
        padding: 0,
        minWidth: 0,
        display: "flex",
        flexWrap: "wrap",
        alignItems: "center",
        gap: "4px 10px",
      }}
    >
      <div style={{ minWidth: 60, fontSize: 19, fontWeight: 700, lineHeight: 1.2 }}>{label}</div>
      <div style={{ flex: "1 1 200px", minWidth: 0, display: "flex", flexWrap: "wrap", gap: 8 }}>
        {choices.map((choice) => (
          <OptionButton
            key={choice.value}
            label={choice.label}
            chosen={choice.value === shown}
            onChoose={() => {
              setShown(choice.value);
              onChoose(choice.value);
            }}
          />
        ))}
      </div>
    </fieldset>
  );
}

/** What a choice does when the row alone would leave the VIP guessing. */
function hintsFor(t: Dictionary, options: RoomOptions, game: GameSummary | null): string[] {
  const hints: string[] = [];
  if (options.length === "quick" && game !== null && !game.hasQuick) {
    hints.push(format(t.picker.quickSame, { game: game.name }));
  }
  if (options.pace === "relaxed") hints.push(t.picker.relaxedHint);
  return hints;
}

export interface RoomOptionsCardProps {
  options: RoomOptions;
  selectedGame: GameSummary | null;
  onSetOptions: (changed: Partial<RoomOptions>) => void;
}

export function RoomOptionsCard({ options, selectedGame, onSetOptions }: RoomOptionsCardProps) {
  const { t } = useLocale();
  return (
    <Card variant="Malt" style={{ padding: "12px 14px", display: "flex", flexDirection: "column", gap: 10 }}>
      <OptionRow
        label={t.picker.length}
        value={options.length}
        choices={[
          { value: "standard", label: t.picker.lengthStandard },
          { value: "quick", label: t.picker.lengthQuick },
        ]}
        onChoose={(length) => onSetOptions({ length })}
      />
      <OptionRow
        label={t.picker.pace}
        value={options.pace}
        choices={[
          { value: "normal", label: t.picker.paceNormal },
          { value: "relaxed", label: t.picker.paceRelaxed },
        ]}
        onChoose={(pace) => onSetOptions({ pace })}
      />
      {hintsFor(t, options, selectedGame).map((hint) => (
        <div
          key={hint}
          style={{ fontSize: 16, lineHeight: 1.25, color: "var(--opg-ink-secondary)", overflowWrap: "break-word" }}
        >
          {hint}
        </div>
      ))}
    </Card>
  );
}
