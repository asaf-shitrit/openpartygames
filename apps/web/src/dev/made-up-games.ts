// Games that do not exist, for measuring the screens that list games at counts the real registry
// has not reached. Only the dev gallery's previews and tests import this: a made-up game must
// never reach `LANDING_GAMES`, `GAME_REGISTRY` or the Worker.
//
// Each name and description is about as long as the longest a shipped game has in that language,
// so a screen that fits these fits the next real game.
import type { Locale } from "@opg/i18n";
import type { GameSummary } from "@opg/protocol";
import type { LandingGame } from "../games";
import { makeGame } from "../screens/fixtures/room";

interface MadeUpCopy {
  name: string;
  /** The game picker's description. */
  blurb: string;
  /** The landing page's shorter one. */
  landingBlurb: string;
}

interface MadeUpGame extends Pick<LandingGame, "id" | "minutes" | "avatar"> {
  copy: Record<Locale, MadeUpCopy>;
}

const MADE_UP_GAMES: readonly MadeUpGame[] = [
  {
    id: "made-up-soundtrack",
    minutes: 15,
    avatar: "robot",
    copy: {
      en: {
        name: "Soundtrack Showdown",
        blurb: "Pick the song that fits the scene, defend your choice, and vote for the best one.",
        landingBlurb: "Pick a song that fits the scene. Defend it, then vote for the best one.",
      },
      he: {
        name: "קרב הפסקולים הגדול",
        blurb: "בחרו שיר שמתאים לסצנה, הגנו על הבחירה שלכם והצביעו לשיר הכי טוב.",
        landingBlurb: "בחרו שיר שמתאים לסצנה הבאה, הגנו על הבחירה שלכם והצביעו לשיר הכי טוב.",
      },
    },
  },
  {
    id: "made-up-potluck",
    minutes: 20,
    avatar: "mushroom",
    copy: {
      en: {
        name: "Suspicious Potluck",
        blurb: "Everyone brings a dish and one of them is a trap. Ask around before you take a bite.",
        landingBlurb: "Everyone brings a dish. One is a trap, so ask before you bite.",
      },
      he: {
        name: "ארוחה חשודה במיוחד",
        blurb: "כולם מביאים מנה, ואחת מהן היא מלכודת. שאלו שאלות לפני הביס הראשון.",
        landingBlurb: "כולם מביאים מנה, ואחת מהן היא מלכודת. שאלו לפני הביס הראשון.",
      },
    },
  },
  {
    id: "made-up-museum",
    minutes: 12,
    avatar: "cloud",
    copy: {
      en: {
        name: "Midnight Museum",
        blurb: "Name the strange exhibit, write its little plaque, and spot the one that is real.",
        landingBlurb: "Write a plaque for a strange exhibit. Spot the one that is real.",
      },
      he: {
        name: "המוזיאון של חצות",
        blurb: "תנו שם למוצג המוזר, כתבו לו שלט קטן ומצאו את השלט האמיתי היחיד.",
        landingBlurb: "כתבו שלט קטן למוצג מוזר במיוחד, ואז מצאו את השלט האמיתי היחיד מבין כולם.",
      },
    },
  },
  {
    id: "made-up-snacks",
    minutes: 10,
    avatar: "blob",
    copy: {
      en: {
        name: "Snack Court",
        blurb: "Two snacks enter, one snack leaves. Argue your case and let the jury decide.",
        landingBlurb: "Two snacks enter, one leaves. Argue your case to the jury.",
      },
      he: {
        name: "בית הדין לחטיפים",
        blurb: "שני חטיפים נכנסים ורק אחד יוצא. טענו את הטענות ותנו לחבר המושבעים להחליט.",
        landingBlurb: "שני חטיפים נכנסים ורק אחד יוצא. טענו מול חבר המושבעים.",
      },
    },
  },
  {
    id: "made-up-weather",
    minutes: 25,
    avatar: "cat",
    copy: {
      en: {
        name: "Weather Or Not",
        blurb: "Forecast what the room will say next and collect points every time it comes true.",
        landingBlurb: "Forecast what the room will say. Score when it comes true.",
      },
      he: {
        name: "תחזית החברים שלי",
        blurb: "נסו לחזות מה יגידו בחדר בסיבוב הבא וצברו נקודות בכל פעם שזה מתגשם.",
        landingBlurb: "נסו לחזות מה יגידו בחדר בסיבוב הבא, וצברו נקודות בכל פעם שזה מתגשם.",
      },
    },
  },
];

// The made-up games come first in both lists, so a list of six still carries their long copy, and
// a preview stays its own screen on the day the real registry reaches the same count.

/** `count` games as the landing page lists them: the made-up ones, then `real` ones. */
export function landingGamesUpTo(
  count: number,
  locale: Locale,
  real: readonly LandingGame[],
): LandingGame[] {
  const madeUp = MADE_UP_GAMES.map(({ id, minutes, avatar, copy }): LandingGame => ({
    id,
    name: copy[locale].name,
    blurb: copy[locale].landingBlurb,
    minPlayers: 3,
    maxPlayers: 8,
    minutes,
    icon: "cards",
    iconFill: "#FFE45C",
    avatar,
  }));
  return [...madeUp, ...real].slice(0, count);
}

/** `count` games as a room view carries them: the made-up ones, then `real` ones. */
export function roomGamesUpTo(
  count: number,
  locale: Locale,
  real: readonly GameSummary[],
): GameSummary[] {
  const madeUp = MADE_UP_GAMES.map(({ id, minutes, copy }) =>
    makeGame({ id, minutes, name: copy[locale].name, blurb: copy[locale].blurb }),
  );
  return [...madeUp, ...real].slice(0, count);
}
