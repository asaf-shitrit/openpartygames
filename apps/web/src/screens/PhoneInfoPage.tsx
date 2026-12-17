// The phone layout of a TV info page (credits, privacy): the same cards, one column, phone type.
import { Card, Highlight, Marker, PhoneScreen } from "@opg/ui";
import { useLocale } from "@opg/i18n";
import { PhoneBrandHeader } from "./PhoneBrandHeader";

export interface InfoCardLink {
  href: string;
  label: string;
}

export interface InfoCard {
  title: string;
  lines: readonly string[];
  note?: string;
  link?: InfoCardLink;
}

export interface PhoneInfoPageProps {
  heading: string;
  cards: readonly InfoCard[];
}

function CardLink({ link }: { link: InfoCardLink }) {
  return (
    <a
      className="opg-link"
      href={link.href}
      target="_blank"
      rel="noreferrer"
      style={{
        alignSelf: "flex-start",
        display: "inline-flex",
        alignItems: "center",
        minHeight: 44,
        fontSize: 18,
        fontWeight: 700,
      }}
    >
      {link.label}
    </a>
  );
}

function InfoCardView({ card, index }: { card: InfoCard; index: number }) {
  const even = index % 2 === 0;
  return (
    <Card
      variant={even ? "M" : "Malt"}
      tilt={even ? -0.5 : 0.5}
      style={{ padding: "16px 18px", display: "flex", flexDirection: "column", gap: 8 }}
    >
      <Marker
        level={2}
        size={24}
        color="var(--opg-marker)"
        style={{ lineHeight: 1.2, overflowWrap: "anywhere" }}
      >
        {card.title}
      </Marker>
      {card.lines.map((line) => (
        <div key={line} style={{ fontSize: 18, lineHeight: 1.4, overflowWrap: "anywhere" }}>
          {line}
        </div>
      ))}
      {card.note ? (
        <div style={{ fontSize: 16, lineHeight: 1.4, color: "var(--opg-ink-secondary)" }}>
          {card.note}
        </div>
      ) : null}
      {card.link ? <CardLink link={card.link} /> : null}
    </Card>
  );
}

export function PhoneInfoPage({ heading, cards }: PhoneInfoPageProps) {
  const { t } = useLocale();
  return (
    <PhoneScreen style={{ gap: 20 }}>
      <PhoneBrandHeader brand={t.join.brand} />
      <Highlight style={{ alignSelf: "flex-start", padding: "0 10px" }}>
        <Marker level={1} size={40} style={{ lineHeight: 1.15 }}>
          {heading}
        </Marker>
      </Highlight>
      {cards.map((card, index) => (
        <InfoCardView key={card.title} card={card} index={index} />
      ))}
    </PhoneScreen>
  );
}
