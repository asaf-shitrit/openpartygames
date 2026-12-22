import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { handOver, renderKeepsake } from "./keepsake";
import type { Keepsake } from "./keepsake-layout";
import { recordingKeepsakeContext } from "../fixtures/keepsake";

const PICTURE: Keepsake = {
  gameName: "Game",
  direction: "ltr",
  blocks: [{ kind: "title", text: "a duck" }],
};
const FILE = new File(["png"], "doodle-bluff-1.png", { type: "image/png" });

type LoadFont = (font: string, text: string) => Promise<FontFace[]>;
type StubbedFeature = { load: LoadFont } | (() => boolean) | ((data: ShareData) => Promise<void>);

/** The browser features this file reaches for, each put back as it was afterwards. */
const restores: (() => void)[] = [];
function stub(target: Navigator | Document, key: string, value: StubbedFeature): void {
  const before = Object.getOwnPropertyDescriptor(target, key);
  Object.defineProperty(target, key, { configurable: true, value });
  restores.push(() => {
    Reflect.deleteProperty(target, key);
    if (before) Object.defineProperty(target, key, before);
  });
}

afterEach(() => {
  for (const restore of restores.splice(0)) restore();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

function surfaces(order: string[]) {
  const sizes: number[][] = [];
  const png = new Blob(["png"], { type: "image/png" });
  const newSurface = (width: number, height: number) => {
    sizes.push([width, height]);
    const { ctx } = recordingKeepsakeContext();
    return {
      ctx: { ...ctx, fillText: () => order.push("text") },
      toPng: () => Promise.resolve(png),
    };
  };
  return { newSurface, sizes, png };
}

describe("renderKeepsake", () => {
  it("loads every face with its own text before it paints a word", async () => {
    const order: string[] = [];
    const load = vi.fn<LoadFont>(() => {
      order.push("font");
      return Promise.resolve([]);
    });
    stub(document, "fonts", { load });
    const { newSurface, sizes, png } = surfaces(order);
    expect(await renderKeepsake(PICTURE, newSurface)).toBe(png);
    expect(load.mock.calls.map(([, text]) => text)).toEqual(["a duck", "Game · openpartygames.org"]);
    expect(order).toEqual(["font", "font", "text", "text"]);
    expect(sizes[1]?.[0]).toBe(1080);
  });

  it("paints anyway when a font never arrives", async () => {
    vi.useFakeTimers();
    stub(document, "fonts", { load: () => new Promise(() => {}) });
    const { newSurface, png } = surfaces([]);
    const picture = renderKeepsake(PICTURE, newSurface);
    await vi.advanceTimersByTimeAsync(2000);
    expect(await picture).toBe(png);
  });

  it("fails where there is no canvas to paint on", async () => {
    await expect(renderKeepsake(PICTURE)).rejects.toThrow("cannot make a picture");
  });
});

describe("handOver", () => {
  const clicked: string[] = [];
  beforeEach(() => {
    clicked.length = 0;
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:picture");
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function click(this: HTMLAnchorElement) {
      clicked.push(this.download);
    });
  });

  function shareThat(share: () => Promise<void>, canShare = true) {
    const spy = vi.fn<(data: ShareData) => Promise<void>>(share);
    stub(navigator, "canShare", () => canShare);
    stub(navigator, "share", spy);
    return spy;
  }

  it("shares the file and downloads nothing", async () => {
    const share = shareThat(() => Promise.resolve());
    expect(await handOver(FILE)).toBe("done");
    expect(share).toHaveBeenCalledWith({ files: [FILE] });
    expect(clicked).toEqual([]);
  });

  it.each(["AbortError", "InvalidStateError"])("downloads nothing when the sheet ends in %s", async (name) => {
    shareThat(() => Promise.reject(new DOMException("closed", name)));
    expect(await handOver(FILE)).toBe("cancelled");
    expect(clicked).toEqual([]);
  });

  it("downloads when the browser refuses to open the sheet", async () => {
    shareThat(() => Promise.reject(new DOMException("too late", "NotAllowedError")));
    expect(await handOver(FILE)).toBe("done");
    expect(clicked).toEqual(["doodle-bluff-1.png"]);
  });

  it("downloads where files cannot be shared, and lets go of the picture later", async () => {
    vi.useFakeTimers();
    const revoke = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    const share = shareThat(() => Promise.resolve(), false);
    expect(await handOver(FILE)).toBe("done");
    expect(share).not.toHaveBeenCalled();
    expect(clicked).toEqual(["doodle-bluff-1.png"]);
    expect(document.querySelector("a")).toBeNull();
    expect(revoke).not.toHaveBeenCalled();
    vi.advanceTimersByTime(60_000);
    expect(revoke).toHaveBeenCalledWith("blob:picture");
  });
});
