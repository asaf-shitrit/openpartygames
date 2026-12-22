// Core Doodle Notebook surfaces and controls.
import type { CSSProperties, InputHTMLAttributes, ReactNode } from "react";
import { useEffect, useId, useRef } from "react";
import { ONE_LINE, useHighlightLines } from "./highlight-lines";
import type { HighlightLine } from "./highlight-lines";

export type CardVariant = "L" | "M" | "Malt";

/** Shared hover/press feedback class for tappable elements, including raw buttons outside the kit. */
export const PRESSABLE_CLASS = "opg-pressable";

const CARD_RADII = {
  L: "var(--opg-radius-l)",
  M: "var(--opg-radius-m)",
  Malt: "var(--opg-radius-m-alt)",
} satisfies Record<CardVariant, string>;

export interface CardProps {
  variant?: CardVariant;
  tilt?: number;
  background?: string;
  children: ReactNode;
  style?: CSSProperties;
  className?: string;
}

export function Card({
  variant = "L",
  tilt,
  background,
  children,
  style,
  className,
}: CardProps) {
  return (
    <div
      className={className}
      style={{
        position: "relative",
        background: background ?? "var(--opg-card)",
        border: "4px solid var(--opg-ink)",
        borderRadius: CARD_RADII[variant],
        transform: tilt === undefined ? undefined : `rotate(${tilt}deg)`,
        ...style,
      }}
    >
      {children}
    </div>
  );
}

export interface StickyNoteProps {
  children: ReactNode;
  tilt?: number;
  style?: CSSProperties;
  className?: string;
}

export function StickyNote({
  children,
  tilt = -1.5,
  style,
  className,
}: StickyNoteProps) {
  return (
    <div
      className={className}
      style={{
        background: "var(--opg-highlight)",
        boxShadow: "0 6px 12px rgba(43, 43, 43, 0.14)",
        transform: `rotate(${tilt}deg)`,
        padding: "12px 14px",
        ...style,
      }}
    >
      {children}
    </div>
  );
}

export interface LinedCardProps {
  children: ReactNode;
  tilt?: number;
  /** Space between the blue rules, and from the edge to the red margin: 38 on phones, more on the TV. */
  ruleGap?: number;
  style?: CSSProperties;
  className?: string;
}

const PHONE_RULE_GAP = 38;

/** Hands the rule spacing to `.opg-lined`, which paints the rules. The TV's margin line is thicker. */
function ruleGapStyle(gap: number) {
  return {
    "--opg-rule-gap": `${gap}px`,
    "--opg-rule-margin-width": gap > PHONE_RULE_GAP ? "4px" : "2px",
  };
}

/** Lined index card: a red margin line, and blue rules at the same spacing. */
export function LinedCard({
  children,
  tilt = 1,
  ruleGap = PHONE_RULE_GAP,
  style,
  className,
}: LinedCardProps) {
  return (
    <div
      className={["opg-lined", className].filter(Boolean).join(" ")}
      style={{
        position: "relative",
        border: "4px solid var(--opg-ink)",
        borderRadius: "var(--opg-radius-m)",
        // Logical, not physical: this gap exists to clear the margin rule `.opg-lined`
        // paints, and that rule follows the card's own text direction. A physical left
        // padding puts the gap on the opposite side from the rule in Hebrew.
        paddingInlineStart: ruleGap + 18,
        ...ruleGapStyle(ruleGap),
        transform: `rotate(${tilt}deg)`,
        ...style,
      }}
    >
      {children}
    </div>
  );
}

export interface TapeProps {
  left?: number | string;
  right?: number | string;
  top?: number | string;
  width?: number | string;
  height?: number | string;
  rotate?: number;
  color?: string;
  style?: CSSProperties;
}

/** Translucent tape strip, absolutely positioned on a relative parent. */
export function Tape({
  left,
  right,
  top = -22,
  width = 180,
  height = 44,
  rotate = -3,
  color,
  style,
}: TapeProps) {
  return (
    <div
      aria-hidden="true"
      style={{
        position: "absolute",
        left,
        right,
        top,
        width,
        height,
        background: color ?? "var(--opg-tape)",
        transform: `rotate(${rotate}deg)`,
        ...style,
      }}
    />
  );
}

export interface HighlightProps {
  children: ReactNode;
  color?: string;
  style?: CSSProperties;
  className?: string;
}

/** One swipe of the pen: along `line`, or across the whole box. */
function Swipe({ color, line }: { color: string; line?: HighlightLine }) {
  return (
    <span
      aria-hidden="true"
      style={{
        position: "absolute",
        left: 0,
        right: line ? undefined : 0,
        ...ONE_LINE,
        ...line,
        background: color,
        borderRadius: 8,
        transform: "rotate(-2deg)",
      }}
    />
  );
}

/** Highlighter swipe behind a key word; words that wrap get a swipe per line. */
export function Highlight({
  children,
  color = "var(--opg-highlight)",
  style,
  className,
}: HighlightProps) {
  const outer = useRef<HTMLSpanElement>(null);
  const text = useRef<HTMLSpanElement>(null);
  const lines = useHighlightLines(outer, text);
  return (
    <span
      ref={outer}
      className={className}
      style={{
        position: "relative",
        display: "inline-block",
        maxWidth: "100%",
        padding: "0 12px",
        ...style,
      }}
    >
      {lines.length === 0 ? (
        <Swipe color={color} />
      ) : (
        lines.map((line) => <Swipe key={line.top} color={color} line={line} />)
      )}
      <span ref={text} style={{ position: "relative", display: "inline-block" }}>
        {children}
      </span>
    </span>
  );
}

export type HeadingLevel = 1 | 2 | 3 | 4 | 5 | 6;

const HEADING_TAGS = {
  1: "h1",
  2: "h2",
  3: "h3",
  4: "h4",
  5: "h5",
  6: "h6",
} satisfies Record<HeadingLevel, "h1" | "h2" | "h3" | "h4" | "h5" | "h6">;

export interface MarkerProps {
  children: ReactNode;
  size?: number;
  color?: string;
  style?: CSSProperties;
  className?: string;
  /**
   * Render as a real `h1`-`h6` instead of a plain `span`, so the text is a heading a
   * screen reader can jump to. Opt-in per call site: `Marker` is also used for
   * non-heading emphasis (stamps, inline callouts, a room code), and giving every one of
   * those a heading role would hand a screen reader an outline that does not match the
   * page. Pick the level the same way you would for real HTML: one `1` per screen.
   */
  level?: HeadingLevel;
}

/** Permanent Marker heading text; a real heading when `level` is given, a span otherwise. */
export function Marker({
  children,
  size = 56,
  color,
  style,
  className,
  level,
}: MarkerProps) {
  const Tag = level === undefined ? "span" : HEADING_TAGS[level];
  return (
    <Tag
      className={["opg-marker", className].filter(Boolean).join(" ")}
      style={{ display: "block", fontSize: size, color, margin: 0, ...style }}
    >
      {children}
    </Tag>
  );
}

export interface StampProps {
  children: ReactNode;
  /** Makes it a real heading, for a screen whose stamp is its title. See `MarkerProps.level`. */
  level?: HeadingLevel;
  size?: number;
  color?: string;
  tilt?: number;
  style?: CSSProperties;
}

/** Marker stamp, e.g. REAL / NAH / IMPOSTER! / VIP / Picked. */
export function Stamp({
  children,
  level,
  size = 38,
  color,
  tilt = -6,
  style,
}: StampProps) {
  const c = color ?? "var(--opg-marker)";
  const Tag = level === undefined ? "div" : HEADING_TAGS[level];
  return (
    <Tag
      className="opg-marker"
      style={{
        margin: 0,
        display: "inline-flex",
        alignItems: "center",
        gap: 8,
        padding: "4px 18px",
        border: `5px solid ${c}`,
        borderRadius: "var(--opg-radius-button)",
        color: c,
        fontSize: size,
        lineHeight: 1.1,
        transform: `rotate(${tilt}deg)`,
        ...style,
      }}
    >
      {children}
    </Tag>
  );
}

export type ButtonSize = "md" | "lg" | "xl" | "hero";

const BUTTON_SIZES = {
  md: { height: 48, padding: "0 18px", fontSize: 18 },
  lg: { height: 60, padding: "0 24px", fontSize: 21 },
  xl: { height: 64, padding: "0 24px", fontSize: 22 },
  hero: { height: 96, padding: "0 52px", fontSize: 44 },
} satisfies Record<
  ButtonSize,
  { height: number; padding: string; fontSize: number }
>;

export type ButtonVariant = "primary" | "secondary" | "danger";

export interface ButtonProps {
  children: ReactNode;
  variant?: ButtonVariant;
  size?: ButtonSize;
  disabled?: boolean;
  /** Shown as small text under the button when it is disabled (never color alone). */
  disabledReason?: string;
  onClick?: () => void;
  fullWidth?: boolean;
  style?: CSSProperties;
  className?: string;
  "aria-label"?: string;
}

/**
 * Background/text pair per variant. Danger reuses --opg-marker-text (5.04:1 on paper,
 * the same darkened red the body-text sites in styles.css use) rather than the brand
 * --opg-marker (4.43:1) — as a fill it carries the button's own label text, which needs
 * the 4.5:1 body-text floor the brand red misses.
 */
const BUTTON_VARIANT_COLORS = {
  primary: { background: "var(--opg-ink)", color: "var(--opg-paper)" },
  secondary: { background: "var(--opg-card)", color: "var(--opg-ink)" },
  danger: { background: "var(--opg-marker-text)", color: "var(--opg-paper)" },
} satisfies Record<ButtonVariant, { background: string; color: string }>;

function buttonStyle(
  dims: (typeof BUTTON_SIZES)[ButtonSize],
  variant: ButtonVariant,
  disabled: boolean,
  fullWidth: boolean,
): CSSProperties {
  const colors = BUTTON_VARIANT_COLORS[variant];
  return {
    // A minimum, not a fixed height: at 200% text a fixed box keeps its size while the words
    // inside it double, and the label spills out of its own button.
    minHeight: dims.height,
    padding: dims.padding,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    background: colors.background,
    color: colors.color,
    border: "4px solid var(--opg-ink)",
    borderRadius: "var(--opg-radius-button)",
    fontFamily: "var(--opg-font-body)",
    fontSize: dims.fontSize,
    fontWeight: 700,
    cursor: disabled ? "not-allowed" : "pointer",
    opacity: disabled ? 0.45 : 1,
    width: fullWidth ? "100%" : undefined,
  };
}

export function Button({
  children,
  variant = "primary",
  size = "lg",
  disabled = false,
  disabledReason,
  onClick,
  fullWidth = false,
  style,
  className,
  "aria-label": ariaLabel,
}: ButtonProps) {
  const dims = BUTTON_SIZES[size];
  return (
    <span
      style={{
        display: "inline-flex",
        flexDirection: "column",
        alignItems: "stretch",
        gap: 4,
        width: fullWidth ? "100%" : undefined,
      }}
    >
      <button
        type="button"
        className={[PRESSABLE_CLASS, className].filter(Boolean).join(" ")}
        aria-label={ariaLabel}
        aria-disabled={disabled || undefined}
        disabled={disabled}
        onClick={disabled ? undefined : onClick}
        style={{ ...buttonStyle(dims, variant, disabled, fullWidth), ...style }}
      >
        {children}
      </button>
      {disabled && disabledReason ? (
        <span
          style={{
            fontSize: 16,
            fontWeight: 700,
            color: "var(--opg-ink-secondary)",
            textAlign: "center",
          }}
        >
          {disabledReason}
        </span>
      ) : null}
    </span>
  );
}

export interface ChipProps {
  children: ReactNode;
  height?: number;
  fontSize?: number;
  style?: CSSProperties;
}

export function Chip({
  children,
  height = 48,
  fontSize = 18,
  style,
}: ChipProps) {
  return (
    <div
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 10,
        minHeight: height,
        maxWidth: "100%",
        padding: `0 ${Math.round(height * 0.45)}px`,
        background: "var(--opg-card)",
        border: "4px solid var(--opg-ink)",
        borderRadius: "var(--opg-radius-button)",
        fontSize,
        lineHeight: 1.1,
        whiteSpace: "nowrap",
        ...style,
      }}
    >
      {children}
    </div>
  );
}

export interface SwitchProps {
  checked: boolean;
  onChange?: (checked: boolean) => void;
  /** Accessible name for the switch itself. */
  label?: string;
  /** The visible state text. Required: the kit has no language of its own to default to. */
  onLabel: string;
  offLabel: string;
  /** Track height; knob and width scale with it. */
  size?: number;
  /**
   * Size of the visible "On"/"Off" text. Defaults to the phone floor (16px+); a caller
   * placing this on the TV surface must raise it to that surface's 28px floor itself, the
   * same way every other TV label sizes its own text — the switch has no way to know which
   * surface it is on.
   */
  labelFontSize?: number;
  disabled?: boolean;
  style?: CSSProperties;
}

function switchTrackStyle(checked: boolean, size: number): CSSProperties {
  return {
    width: Math.round(size * 1.9),
    height: size,
    padding: 4,
    display: "flex",
    alignItems: "center",
    justifyContent: checked ? "flex-end" : "flex-start",
    background: checked ? "var(--opg-ink)" : "var(--opg-card)",
    border: "3px solid var(--opg-ink)",
    borderRadius: 999,
  };
}

function switchKnobStyle(checked: boolean, knob: number): CSSProperties {
  return {
    width: knob,
    height: knob,
    borderRadius: "50%",
    background: checked ? "var(--opg-highlight)" : "var(--opg-ink)",
  };
}

/** On/off switch that always shows its state as text next to it. */
export function Switch({
  checked,
  onChange,
  label,
  onLabel,
  offLabel,
  size = 42,
  labelFontSize = 18,
  disabled = false,
  style,
}: SwitchProps) {
  const knob = Math.round(size * 0.67);
  const hitHeight = Math.max(44, size);
  return (
    <div
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 10,
        ...style,
      }}
    >
      <button
        type="button"
        role="switch"
        className={PRESSABLE_CLASS}
        aria-checked={checked}
        aria-label={label}
        disabled={disabled}
        onClick={onChange ? () => onChange(!checked) : undefined}
        style={{
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          minHeight: hitHeight,
          minWidth: 44,
          padding: 0,
          background: "transparent",
          border: "none",
          cursor: disabled ? "not-allowed" : "pointer",
          opacity: disabled ? 0.45 : 1,
        }}
      >
        <span style={switchTrackStyle(checked, size)}>
          <span style={switchKnobStyle(checked, knob)} />
        </span>
      </button>
      <span style={{ fontSize: labelFontSize, fontWeight: 700 }}>
        {checked ? onLabel : offLabel}
      </span>
    </div>
  );
}

export interface TextInputProps {
  value: string;
  onChange: (value: string) => void;
  label?: string;
  placeholder?: string;
  maxLength?: number;
  id?: string;
  name?: string;
  type?: InputHTMLAttributes<HTMLInputElement>["type"];
  inputMode?: InputHTMLAttributes<HTMLInputElement>["inputMode"];
  autoComplete?: string;
  autoFocus?: boolean;
  disabled?: boolean;
  hint?: string;
  error?: string;
  /** Replaces the default small-caps look of the label, e.g. for a marker heading. */
  labelStyle?: CSSProperties;
  /** "lg" is the one answer a whole screen is about. */
  size?: "md" | "lg";
  style?: CSSProperties;
}

const INPUT_STYLE: CSSProperties = {
  minHeight: 60,
  padding: "0 18px",
  background: "var(--opg-card)",
  border: "4px solid var(--opg-ink)",
  borderRadius: "var(--opg-radius-button)",
  fontFamily: "var(--opg-font-body)",
  fontSize: 22,
  fontWeight: 700,
  color: "var(--opg-ink)",
};

const LARGE_INPUT_STYLE: CSSProperties = {
  ...INPUT_STYLE,
  minHeight: 68,
  fontSize: 26,
};

function FieldLabel({
  htmlFor,
  children,
  style,
}: {
  htmlFor: string;
  children: ReactNode;
  style?: CSSProperties;
}) {
  return (
    <label
      htmlFor={htmlFor}
      style={{
        fontSize: 17,
        fontWeight: 700,
        letterSpacing: "0.12em",
        textTransform: "uppercase",
        color: "var(--opg-ink-secondary)",
        ...style,
      }}
    >
      {children}
    </label>
  );
}

function FieldMessage({ error, hint }: { error?: string; hint?: string }) {
  if (error) {
    return (
      <span
        style={{ fontSize: 17, fontWeight: 700, color: "var(--opg-marker-text)" }}
      >
        {error}
      </span>
    );
  }
  if (hint) {
    return (
      <span style={{ fontSize: 17, color: "var(--opg-ink-secondary)" }}>
        {hint}
      </span>
    );
  }
  return null;
}

export function TextInput({
  value,
  onChange,
  label,
  placeholder,
  maxLength,
  id,
  name,
  type = "text",
  inputMode,
  autoComplete,
  autoFocus,
  disabled,
  hint,
  error,
  labelStyle,
  size = "md",
  style,
}: TextInputProps) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (autoFocus) inputRef.current?.focus();
  }, [autoFocus]);
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        gap: 8,
        width: "100%",
        ...style,
      }}
    >
      {label ? (
        <FieldLabel htmlFor={inputId} style={labelStyle}>
          {label}
        </FieldLabel>
      ) : null}
      <input
        ref={inputRef}
        id={inputId}
        name={name}
        type={type}
        inputMode={inputMode}
        autoComplete={autoComplete}
        disabled={disabled}
        value={value}
        maxLength={maxLength}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        style={size === "lg" ? LARGE_INPUT_STYLE : INPUT_STYLE}
      />
      <FieldMessage error={error} hint={hint} />
    </div>
  );
}
