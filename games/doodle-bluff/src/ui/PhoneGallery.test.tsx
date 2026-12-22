// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { PlayerSummary } from "@opg/protocol";
import { DICTIONARIES, en, LocaleProvider } from "@opg/i18n";
import type { DoodleGalleryEntry } from "../state";
import { drawingKeepsake } from "./keepsake";
import { mineFirst, PhoneGallery } from "./PhoneGallery";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const PLAYERS: PlayerSummary[] = ["maya", "dov"].map((id) => ({
  id, name: id === "maya" ? "Maya" : "Dov", avatar: "star", connected: true, isVip: false, crowns: 0, waitingForNextGame: false,
}));

function entry(artistId: string, title: string, foundByCount: number | null = 1): DoodleGalleryEntry {
  return { drawingId: `${artistId}:0`, artistId, doodle: { v: 1, s: [] }, title, shown: foundByCount !== null, foundByCount };
}

const ENTRIES = [entry("maya", "a duck"), entry("dov", "a bus", null), entry("gone", "a cat", 2)];

function renderGallery() {
  return render(
    <LocaleProvider>
      <PhoneGallery entries={ENTRIES} players={PLAYERS} me="dov" clock={{ now: () => 0 }} />
    </LocaleProvider>,
  );
}

describe("PhoneGallery", () => {
  it("puts the viewer's own drawings first and keeps everyone else in order", () => {
    expect(mineFirst(ENTRIES, "dov").map((each) => each.artistId)).toEqual(["dov", "maya", "gone"]);
  });

  it("makes every drawing a button that says who drew it, its title and that it saves", () => {
    renderGallery();
    expect(screen.getByRole("heading", { name: en.doodleBluff.tapToSave })).toBeTruthy();
    const names = screen.getAllByRole("button").map((each) => each.textContent);
    expect(names).toHaveLength(3);
    expect(names[0]).toContain("Dov");
    expect(names[0]).toContain(en.doodleBluff.neverShown);
    expect(names[2]).toContain(en.common.someone);
    expect(names.every((name) => name.includes(en.kit.keepsake.save))).toBe(true);
  });

  it("reports on the drawing that was tapped, and no other", async () => {
    // happy-dom has no 2D canvas, which is also what a browser that cannot make a picture does.
    vi.spyOn(console, "warn").mockImplementation(() => {});
    renderGallery();
    fireEvent.click(screen.getByRole("button", { name: /a duck/ }));
    expect(await screen.findByText(en.kit.keepsake.failed)).toBeTruthy();
    expect(screen.getByRole("button", { name: /a duck/ }).textContent).toContain(en.kit.keepsake.failed);
    expect(screen.getAllByText(en.kit.keepsake.save)).toHaveLength(2);
  });
});

describe("drawingKeepsake", () => {
  it("is the drawing, its real title and its artist, in the reader's language", () => {
    const [first] = ENTRIES;
    if (first === undefined) throw new Error("no entry");
    const picture = drawingKeepsake({ entry: first, name: "Maya", t: DICTIONARIES.he, dir: "rtl" });
    expect(picture.direction).toBe("rtl");
    expect(picture.gameName).toBe(DICTIONARIES.he.doodleBluff.title);
    expect(picture.blocks.map((block) => block.kind)).toEqual(["drawing", "title", "note"]);
    expect(picture.blocks).toContainEqual({ kind: "title", text: "a duck" });
    expect(picture.blocks).toContainEqual({ kind: "note", text: "צויר על ידי Maya" });
  });
});
