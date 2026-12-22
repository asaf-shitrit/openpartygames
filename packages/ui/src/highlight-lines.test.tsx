import { act, cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { highlightLines } from "./highlight-lines";
import { Highlight } from "./primitives";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const box = (left: number, top: number, width: number, height = 60) => ({
  left,
  top,
  width,
  height,
});

describe("highlightLines", () => {
  it("leaves words on one line to the plain bar", () => {
    // Two scripts on one line paint as two runs a few pixels apart.
    expect(highlightLines([box(10, 0, 100), box(110, 6, 80)], box(0, 0, 200), 200, 10)).toEqual([]);
  });

  it("gives each wrapped line a bar as long as its own words", () => {
    const lines = highlightLines([box(10, 0, 280), box(10, 46, 120)], box(0, 0, 300, 92), 300, 10);
    expect(lines).toEqual([
      { left: 0, width: 300, top: "22%", height: "25%" },
      { left: 0, width: 140, top: "72%", height: "25%" },
    ]);
  });

  it("follows centred lines, and reads them the same on a scaled stage", () => {
    const full = highlightLines([box(20, 0, 260), box(100, 46, 100)], box(0, 0, 300, 92), 300, 10);
    const half = highlightLines(
      [box(10, 0, 130, 30), box(50, 23, 50, 30)],
      box(0, 0, 150, 46),
      300,
      10,
    );
    expect(full.map((line) => [line.left, line.width])).toEqual([
      [10, 280],
      [90, 120],
    ]);
    expect(half).toEqual(full);
  });
});

function rectList(rects: DOMRect[]): DOMRectList {
  return Object.assign(rects, { item: (index: number) => rects[index] ?? null });
}

function bars(container: HTMLElement): number {
  return container.querySelectorAll('[aria-hidden="true"]').length;
}

describe("Highlight, wrapped", () => {
  it("draws one bar per line, and goes back to one when the words fit again", () => {
    const rects = vi.spyOn(Range.prototype, "getClientRects");
    vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(300);
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue(
      new DOMRect(0, 0, 300, 92),
    );
    rects.mockImplementation(() =>
      rectList([new DOMRect(10, 0, 280, 60), new DOMRect(10, 46, 120, 60)]),
    );
    const { container, rerender } = render(<Highlight>you and your phones</Highlight>);
    expect(bars(container)).toBe(2);

    rects.mockImplementation(() => rectList([new DOMRect(10, 0, 100, 60)]));
    act(() => rerender(<Highlight>phones</Highlight>));
    expect(bars(container)).toBe(1);
  });

  it("measures again once a late font lands, and stops when it goes away", () => {
    const fonts = new EventTarget();
    Object.defineProperty(document, "fonts", { value: fonts, configurable: true });
    try {
      const rects = vi.spyOn(Range.prototype, "getClientRects");
      const { unmount } = render(<Highlight>word</Highlight>);
      rects.mockClear();
      act(() => {
        fonts.dispatchEvent(new Event("loadingdone"));
      });
      expect(rects).toHaveBeenCalled();
      unmount();
      rects.mockClear();
      fonts.dispatchEvent(new Event("loadingdone"));
      expect(rects).not.toHaveBeenCalled();
    } finally {
      Reflect.deleteProperty(document, "fonts");
    }
  });
});
