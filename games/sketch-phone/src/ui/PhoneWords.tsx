// The two phases that end in words: the first line of a chain, and describing a drawing.
import { useState } from "react";
import type { ServerClock } from "@opg/ui";
import { Button, Icon } from "@opg/ui";
import { format, useLocale } from "@opg/i18n";
import type { SketchPlayerView } from "../state";
import { TEXT_MAX_LENGTH } from "../state";
import { describeHintOf, linkLabel, nameOf } from "./common";
import { BOTTOM, COLUMN, drawingWidth } from "./phone-body";
import type { BodyProps } from "./phone-body";
import { DrawingFrame, TaskHeading, WordsSheet } from "./pieces";

/** A phrase can go when there is a link to fill and the words fit. */
function sendableWords(linkId: string | null, clean: string): boolean {
  return linkId !== null && clean.length > 0 && clean.length <= TEXT_MAX_LENGTH;
}

/** One line of help under or over the field. */
function Hint({ children }: { children: string }) {
  return <div style={{ fontSize: 17, lineHeight: 1.4, color: "var(--opg-ink-secondary)" }}>{children}</div>;
}

/**
 * What a describer has to put into words, with where it came from. A drawing shows itself; the
 * rare case where a drawing never arrived shows the words it was meant to draw, so the describer
 * still has something to describe.
 */
function DrawingToDescribe({ input, label, clock }: {
  input: SketchPlayerView["input"];
  label: string;
  clock: ServerClock;
}) {
  if (input === null) return null;
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 8 }}>
      {input.doodle === null ? (
        <WordsSheet text={input.text} fontSize={22} tilt={-0.6} style={{ width: "100%", paddingBlock: 18, paddingInlineEnd: 14 }} />
      ) : (
        <DrawingFrame doodle={input.doodle} label={label} clock={clock} size={260} width={drawingWidth(260, 140, 500)} tilt={-0.6} />
      )}
      {/* The drawing has already said whose it is to a screen reader. */}
      <div
        aria-hidden={input.doodle !== null}
        style={{ fontSize: 17, fontWeight: 700, textAlign: "center", overflowWrap: "anywhere", color: "var(--opg-ink-secondary)" }}
      >
        {label}
      </div>
    </div>
  );
}

/**
 * Starting points, offered as taps rather than invented: the phrases the room's packs dealt this
 * phone, so a player who cannot think of one still has three the table's own content carries.
 */
function SuggestionChips({ phrases, onPick }: { phrases: readonly string[]; onPick: (phrase: string) => void }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      {phrases.map((phrase) => (
        <Button
          key={phrase}
          fullWidth
          size="md"
          variant="secondary"
          onClick={() => onPick(phrase)}
          style={{ justifyContent: "flex-start", padding: "6px 14px", border: "3px solid var(--opg-ink)", fontSize: 17, lineHeight: 1.2, textAlign: "start" }}
        >
          <Icon name="pencil" size={20} />
          <span style={{ minWidth: 0, overflowWrap: "anywhere" }}>{phrase}</span>
        </Button>
      ))}
    </div>
  );
}

function WordsField({ text, count, placeholder, onChange }: {
  text: string;
  count: number;
  placeholder: string;
  onChange: (text: string) => void;
}) {
  const { t } = useLocale();
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      <input
        aria-label={t.sketchPhone.writeSomething}
        value={text}
        maxLength={TEXT_MAX_LENGTH}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        style={{
          width: "100%",
          minWidth: 0,
          minHeight: 72,
          padding: "0 18px",
          fontSize: 22,
          fontWeight: 700,
          fontFamily: "var(--opg-font-body)",
          background: "var(--opg-card)",
          border: "4px solid var(--opg-ink)",
          borderRadius: "var(--opg-radius-button)",
          color: "var(--opg-ink)",
        }}
      />
      <span dir="ltr" style={{ alignSelf: "flex-end", fontSize: 16, fontWeight: 700, color: "var(--opg-ink-secondary)" }}>
        {format(t.sketchPhone.counter, { count, max: TEXT_MAX_LENGTH })}
      </span>
    </div>
  );
}

/** The field's words, cleaned the way the room cleans them, and the button that sends them. */
function useWords({ view, send }: Pick<BodyProps, "view" | "send">) {
  const [text, setText] = useState(view.myWords ?? "");
  const clean = text.trim().replace(/\s+/g, " ");
  const sendable = sendableWords(view.myLinkId, clean);
  const onSend = () => {
    if (sendable) send({ type: "words", text: clean });
  };
  return { text, setText, count: clean.length, sendable, onSend };
}

function SendButton({ sendable, onSend }: { sendable: boolean; onSend: () => void }) {
  const { t } = useLocale();
  return (
    <div style={BOTTOM}>
      <Button fullWidth size="lg" disabled={!sendable} disabledReason={t.sketchPhone.needWords} onClick={onSend}>
        {t.sketchPhone.sendIt}
        <Icon name="arrow-right" size={22} />
      </Button>
    </div>
  );
}

export function WriteStage({ view, send }: BodyProps) {
  const { t } = useLocale();
  const words = useWords({ view, send });
  return (
    <div style={COLUMN}>
      <TaskHeading size={30}>{t.sketchPhone.writeSomething}</TaskHeading>
      <Hint>{t.sketchPhone.writeHint}</Hint>
      <WordsField text={words.text} count={words.count} placeholder={view.mySuggestions[0] ?? ""} onChange={words.setText} />
      <SuggestionChips phrases={view.mySuggestions} onPick={words.setText} />
      <SendButton sendable={words.sendable} onSend={words.onSend} />
    </div>
  );
}

export function DescribeStage({ view, players, clock, send }: BodyProps) {
  const { t } = useLocale();
  const words = useWords({ view, send });
  const input = view.input;
  const label = input === null ? "" : linkLabel(t, input.kind, nameOf(players, input.authorId, t.common.someone));
  return (
    <div style={COLUMN}>
      <TaskHeading size={30}>{t.sketchPhone.whatIsThis}</TaskHeading>
      <DrawingToDescribe input={input} label={label} clock={clock} />
      <WordsField text={words.text} count={words.count} placeholder={t.sketchPhone.describePlaceholder} onChange={words.setText} />
      <Hint>{describeHintOf(t, view)}</Hint>
      <SendButton sendable={words.sendable} onSend={words.onSend} />
    </div>
  );
}
