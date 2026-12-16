// design/TVCredits.dc.html — route /credits, on the stage; PhoneCredits is its phone layout.
import { useLocale } from "@opg/i18n";
import type { Dictionary } from "@opg/i18n";
import {
  AUDIO_CREDITS,
  Card,
  Highlight,
  Marker,
  MUSIC_CREDITS,
  TvHeader,
} from "@opg/ui";
import type { AudioCredit, AudioLicense, MusicCredit } from "@opg/ui";
import { PhoneInfoPage } from "./PhoneInfoPage";
import { TvPage } from "./shared";

export interface SoundCreditLine {
  author: string;
  licenses: readonly AudioLicense[];
}

/** One line per author, with every license that author's samples carry. */
export function soundCreditLines(
  credits: readonly AudioCredit[],
): SoundCreditLine[] {
  const byAuthor = new Map<string, Set<AudioLicense>>();
  for (const credit of credits) {
    const licenses = byAuthor.get(credit.author) ?? new Set<AudioLicense>();
    licenses.add(credit.license);
    byAuthor.set(credit.author, licenses);
  }
  return [...byAuthor].map(([author, licenses]) => ({
    author,
    licenses: [...licenses],
  }));
}

const LICENSE_LABELS = {
  "CC0-1.0": "CC0",
  "CC-BY-3.0": "CC BY 3.0",
  "CC-BY-4.0": "CC BY 4.0",
} satisfies Record<AudioLicense, string>;

function licenseNote(lines: readonly SoundCreditLine[]): string {
  const labels = new Set<string>();
  for (const line of lines) {
    for (const license of line.licenses) labels.add(LICENSE_LABELS[license]);
  }
  return [...labels].join(" · ");
}

/** One line per music file: title, author and exact license, so CC-BY attribution is precise. */
export function musicCreditLines(credits: readonly MusicCredit[]): string[] {
  return credits.map(
    (credit) =>
      `${credit.title} — ${credit.author} (${LICENSE_LABELS[credit.license]})`,
  );
}

interface CreditCard {
  title: string;
  lines: string[];
  note?: string;
  variant: "M" | "Malt";
  tilt: number;
}

const SOUND_LINES = soundCreditLines(AUDIO_CREDITS);
const MUSIC_LINES = musicCreditLines(MUSIC_CREDITS);

function buildCards(t: Dictionary): CreditCard[] {
  return [
    {
      title: t.status.creditsGameDesignTitle,
      lines: [t.status.creditsGameDesignLine],
      variant: "M",
      tilt: -1,
    },
    {
      title: t.status.creditsMusicTitle,
      lines: MUSIC_LINES,
      variant: "Malt",
      tilt: 1,
    },
    {
      title: t.status.creditsSoundTitle,
      lines: SOUND_LINES.map((line) => line.author),
      note: licenseNote(SOUND_LINES),
      variant: "M",
      tilt: -0.5,
    },
    {
      title: t.status.creditsFactsTitle,
      lines: [t.status.creditsFactsWikipedia, t.status.creditsFactsOpenTrivia],
      note: "CC BY-SA 4.0",
      variant: "Malt",
      tilt: 1,
    },
    {
      title: t.status.creditsFontsTitle,
      lines: ["Permanent Marker", "Atkinson Hyperlegible"],
      variant: "M",
      tilt: -1,
    },
    {
      title: t.status.creditsLicenseTitle,
      lines: [t.status.creditsLicenseLine],
      variant: "Malt",
      tilt: 0.5,
    },
  ];
}

/** The phone layout: the same cards in one column, at phone type sizes. */
export function PhoneCredits() {
  const { t } = useLocale();
  return <PhoneInfoPage heading={t.status.creditsHeading} cards={buildCards(t)} />;
}

export function TvCredits() {
  const { t } = useLocale();
  const cards = buildCards(t);
  return (
    <TvPage>
      <TvHeader variant="brand" />
      <Highlight
        style={{ alignSelf: "flex-start", marginTop: 12, padding: "0 14px" }}
      >
        <Marker level={1} size={96}>{t.status.creditsHeading}</Marker>
      </Highlight>
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
          gap: "44px 40px",
          marginTop: 16,
        }}
      >
        {cards.map((card) => (
          <Card
            key={card.title}
            variant={card.variant}
            tilt={card.tilt}
            style={{
              padding: "32px 36px 36px",
              display: "flex",
              flexDirection: "column",
              gap: 14,
            }}
          >
            <Marker
              level={2}
              size={40}
              color="var(--opg-marker)"
              style={{ lineHeight: 1.15 }}
            >
              {card.title}
            </Marker>
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              {card.lines.map((line) => (
                <div key={line} style={{ fontSize: 34, lineHeight: 1.3 }}>
                  {line}
                </div>
              ))}
              {card.note ? (
                <div
                  style={{
                    fontSize: 30,
                    lineHeight: 1.3,
                    color: "var(--opg-ink-secondary)",
                  }}
                >
                  {card.note}
                </div>
              ) : null}
            </div>
          </Card>
        ))}
      </div>
    </TvPage>
  );
}
