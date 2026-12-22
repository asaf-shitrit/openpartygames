// Makes the picture and hands it to the player, all on their own device: nothing here talks to
// the network, except that a font face the screen has not needed yet may still be fetched.
import { layoutKeepsake } from "./keepsake-layout";
import type { Keepsake, KeepsakeFonts, KeepsakeLayout } from "./keepsake-layout";
import { paintKeepsake } from "./keepsake-paint";
import type { KeepsakeCanvasContext } from "./keepsake-paint";

/**
 * How long a picture waits for its fonts. A browser only opens the share sheet within a few
 * seconds of the tap, so on a bad connection a fallback face beats no picture.
 */
const FONT_WAIT_MS = 1500;
/** The download has long started by then; Safari drops one whose URL is revoked too early. */
const REVOKE_AFTER_MS = 60_000;

/** The page's own font stacks, which `<html lang>` switches for Hebrew (styles.css). */
function pageFonts(): KeepsakeFonts {
  const style = window.getComputedStyle(document.documentElement);
  const family = (name: string) => style.getPropertyValue(name).trim() || "sans-serif";
  return { marker: family("--opg-font-marker"), body: family("--opg-font-body") };
}

/** Something to paint on that can be read back as a PNG. */
export interface KeepsakeSurface {
  ctx: KeepsakeCanvasContext;
  toPng: () => Promise<Blob>;
}

/** A canvas that is never put on the page. */
function canvasSurface(width: number, height: number): KeepsakeSurface {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (ctx === null) throw new Error("This browser cannot make a picture");
  return { ctx, toPng: () => pngOf(canvas) };
}

function layoutOn(ctx: KeepsakeCanvasContext, keepsake: Keepsake, fonts: KeepsakeFonts): KeepsakeLayout {
  return layoutKeepsake(keepsake, fonts, (text, font) => {
    ctx.font = font;
    return ctx.measureText(text).width;
  });
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms);
  });
}

/**
 * Asks for every face the picture uses, with the very text it sets: the faces are split by
 * script, so loading one without its text can fetch the wrong half. A canvas never waits for a
 * face by itself; it silently paints the fallback.
 */
async function loadFonts(layout: KeepsakeLayout): Promise<void> {
  const wanted = layout.items.flatMap((item) =>
    item.kind === "text" ? [document.fonts.load(item.font, item.lines.join(" "))] : [],
  );
  await Promise.race([Promise.allSettled(wanted), wait(FONT_WAIT_MS)]);
}

function pngOf(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob === null) reject(new Error("The picture came out empty"));
      else resolve(blob);
    }, "image/png");
  });
}

/** The picture as a PNG. */
export async function renderKeepsake(keepsake: Keepsake, newSurface = canvasSurface): Promise<Blob> {
  const fonts = pageFonts();
  const ruler = newSurface(1, 1);
  await loadFonts(layoutOn(ruler.ctx, keepsake, fonts));
  // Laid out again now the faces are in: the first pass may have measured the fallback.
  const layout = layoutOn(ruler.ctx, keepsake, fonts);
  const surface = newSurface(layout.width, layout.height);
  paintKeepsake(surface.ctx, layout);
  return surface.toPng();
}

function download(file: File): void {
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = file.name;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), REVOKE_AFTER_MS);
}

function canShareFile(file: File): boolean {
  return "canShare" in navigator && navigator.canShare({ files: [file] });
}

/** The player closed the sheet, or one is still open from the tap before. */
const NOT_A_FAILURE = new Set(["AbortError", "InvalidStateError"]);

export type HandOver = "done" | "cancelled";

/**
 * Opens the phone's share sheet with the picture, or downloads it where there is none. Closing
 * the sheet is a choice, so nothing is downloaded then; a sheet that refused to open (the tap was
 * too long ago) falls back to the download.
 */
export async function handOver(file: File): Promise<HandOver> {
  if (canShareFile(file)) {
    try {
      await navigator.share({ files: [file] });
      return "done";
    } catch (error) {
      if (error instanceof DOMException && NOT_A_FAILURE.has(error.name)) return "cancelled";
    }
  }
  download(file);
  return "done";
}
