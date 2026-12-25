// A Hebrew line about a player must not pick a gender for them (CODING_STANDARDS.md).
//
// Hebrew verbs agree with their subject, so "{name} מקליד" is wrong for half the players. The
// rewrite is a noun phrase: "{name} בהקלדה". This looks only for a person opening a clause with
// one of the listed verbs straight after. It is a net for the forms that have already slipped
// in, not a grammar checker, and it stays quiet when the subject is a thing: in
// "השקר של {author} תפס אתכם" the lie did the catching.
import { describe, expect, it } from "vitest";
import { he } from "./he";

const PERSON = "(?:ה-VIP|המתחזה|\\{(?:name|vip|accused|author|owner)\\})";

/** Where a subject can stand: opening a clause, or straight after ש or כש ("עד שה-VIP…"). */
const CLAUSE_START = "(?:(?:^|[.,:;!?…—] )(?:רק )?ו?|(?<![א-ת])כ?ש)";

/** Commas between the subject and its verb: "ה-VIP, {name}, בוחר", "{name}, ה-VIP, בוחר". */
const ASIDE = "(?:, \\{\\w+\\})?,?";

const GENDERED_VERBS = [
  "בוחר", "בוחרת", "יכול", "יכולה", "הוציא", "הוציאה", "מדליק", "מדליקה",
  "יודע", "יודעת", "מבלף", "מבלפת", "שומר", "שומרת", "התחמק", "התחמקה", "חמק", "חמקה",
  "זוהה", "זוהתה", "נתפס", "נתפסה", "היה", "הייתה", "גנב", "גנבה",
  "מקליד", "מקלידה", "חושב", "חושבת", "מנחש", "מנחשת", "ניחש", "ניחשה", "נותן", "נותנת",
  "מצייר", "מציירת", "צייר", "ציירה", "כותב", "כותבת", "כתב", "כתבה",
  "הצביע", "הצביעה", "זיהה", "זיהתה", "מצא", "מצאה",
].join("|");

const PERSON_THEN_VERB = new RegExp(`${CLAUSE_START}${PERSON}${ASIDE} (?:${GENDERED_VERBS})(?![א-ת])`);

/** "בוחר/ת", "שחקן/ית". */
const SLASH_FORM = /[א-ת]\/(?:ה|ת|ית|ים|ות)(?![א-ת])/;

function picksAGender(line: string): boolean {
  return PERSON_THEN_VERB.test(line) || SLASH_FORM.test(line);
}

/** Every string in the dictionary, as `key: value` for the failure message. */
function entries(): { key: string; value: string }[] {
  const found: { key: string; value: string }[] = [];
  JSON.stringify(he, (key, value) => {
    if (Object(value) !== value) found.push({ key, value: String(value) });
    return value;
  });
  return found;
}

describe("Hebrew lines about a player", () => {
  it("never pick a gender for them", () => {
    const all = entries();
    expect(all.length).toBeGreaterThan(300);
    const offenders = all.filter(({ value }) => picksAGender(value));
    expect(offenders).toEqual([]);
  });

  it.each([
    "ה-VIP, {name}, בוחר את המשחק.",
    "{name}, ה-VIP, בוחר את המשחק.",
    "{name}, ה-VIP הוציא אתכם מהחדר.",
    "רק ה-VIP יכול לעשות את זה.",
    "חפיסות למבוגרים כבויות עד שה-VIP מדליק אותן.",
    "לאחד מכם יש פיתיון, והמתחזה יודע את זה.",
    "תקשיבו טוב. המתחזה מבלף.",
    "{name} מקלידה…",
    "בוחר/ת משחק",
  ])("catches %s", (line) => {
    expect(picksAGender(line)).toBe(true);
  });

  it.each([
    "בחירת המשחק אצל {name}, ה-VIP.",
    "{name} בהקלדה…",
    "השקר של {author} תפס אתכם",
    "הציור של {name} היה הכי מצחיק",
    "הנקודות נשארות אצל המתחזה.",
    "הציור רימה {people}",
  ])("leaves %s alone", (line) => {
    expect(picksAGender(line)).toBe(false);
  });
});
