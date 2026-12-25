// Guards the Sketch Phone UI against a hardcoded English string quietly creeping back in as raw JSX
// text: it should route through `t.*` (see games/most-likely-to/src/ui/no-hardcoded-copy.test.ts for
// the sibling version). It reads the folder, so a new screen is covered the day it is added.
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const FOLDER = new URL(".", import.meta.url);
const SCREEN_FILES = readdirSync(FOLDER).filter((file) => file.endsWith(".tsx") && !file.endsWith(".test.tsx"));

/** A JSX text node: letters immediately between a closing `>` and an opening `</`. */
const TEXT_NODE = />[A-Z][^<>{}\n]{1,80}<\//g;

/** Words typed after a `{expression}`, in the same JSX text run: `{formatPoints(total)} total`. */
const TRAILING_WORDS = /\}\)?\}?[ \t]+[A-Za-z]{3,}(?: [A-Za-z]{2,})*[ \t]*(?:<\/|\n)/g;

describe("no hardcoded copy in the Sketch Phone UI", () => {
  it("finds the screens", () => {
    expect(SCREEN_FILES).toEqual(expect.arrayContaining(["Host.tsx", "Phone.tsx"]));
  });

  it.each(SCREEN_FILES)("%s has none", (file) => {
    const source = readFileSync(new URL(file, FOLDER), "utf8");
    expect(source.match(TEXT_NODE) ?? []).toEqual([]);
    expect(source.match(TRAILING_WORDS) ?? []).toEqual([]);
  });
});
