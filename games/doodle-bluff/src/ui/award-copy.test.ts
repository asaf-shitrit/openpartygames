import { describe, expect, it } from "vitest";
import { en, he } from "@opg/i18n";
import type { Award } from "@opg/protocol";
import { doodleBluffAwardCopy } from "./award-copy";

function award(id: string, value: number): Award {
  return { id, playerIds: ["p1"], value };
}

describe("doodleBluffAwardCopy", () => {
  it("pen-of-the-people: singular and plural", () => {
    expect(doodleBluffAwardCopy(award("pen-of-the-people", 1), en)).toEqual({
      title: "Pen of the people",
      detail: "1 person knew what you drew",
    });
    expect(doodleBluffAwardCopy(award("pen-of-the-people", 4), en)).toEqual({
      title: "Pen of the people",
      detail: "4 people knew what you drew",
    });
  });

  it("pen-of-the-people in Hebrew: nothing plural is asked to agree with a single person", () => {
    expect(doodleBluffAwardCopy(award("pen-of-the-people", 1), he)?.detail).toBe(
      "מה שציירתם זוהה על ידי אדם אחד",
    );
    expect(doodleBluffAwardCopy(award("pen-of-the-people", 4), he)?.detail).toBe(
      "מה שציירתם זוהה על ידי 4 אנשים",
    );
  });

  it("master-forger: singular and plural", () => {
    expect(doodleBluffAwardCopy(award("master-forger", 1), en)).toEqual({
      title: "Master forger",
      detail: "Fooled 1 person with fake titles",
    });
    expect(doodleBluffAwardCopy(award("master-forger", 3), en)).toEqual({
      title: "Master forger",
      detail: "Fooled 3 people with fake titles",
    });
  });

  it("sharp-eye: singular and plural", () => {
    expect(doodleBluffAwardCopy(award("sharp-eye", 1), en)).toEqual({
      title: "Sharp eye",
      detail: "Found the real title 1 time",
    });
    expect(doodleBluffAwardCopy(award("sharp-eye", 5), en)).toEqual({
      title: "Sharp eye",
      detail: "Found the real title 5 times",
    });
  });

  it("muse: singular and plural, in both languages", () => {
    expect(doodleBluffAwardCopy(award("muse", 1), en)?.detail).toBe("Got the Artist's Pick stamp 1 time");
    expect(doodleBluffAwardCopy(award("muse", 2), en)).toEqual({
      title: "The muse",
      detail: "Got the Artist's Pick stamp 2 times",
    });
    expect(doodleBluffAwardCopy(award("muse", 2), he)?.detail).toBe("הכותרות זכו בבחירת המכחול 2 פעמים");
  });

  it("abstract-artist: singular and plural", () => {
    expect(doodleBluffAwardCopy(award("abstract-artist", 1), en)).toEqual({
      title: "Abstract artist",
      detail: "Fooled 1 person — nobody found the truth",
    });
    expect(doodleBluffAwardCopy(award("abstract-artist", 2), en)).toEqual({
      title: "Abstract artist",
      detail: "Fooled 2 people — nobody found the truth",
    });
  });

  it("returns null for an unknown id", () => {
    expect(doodleBluffAwardCopy(award("mystery", 1), en)).toBeNull();
  });
});
