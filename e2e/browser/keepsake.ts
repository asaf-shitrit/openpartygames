// Saving a drawing as a picture, with the real canvas, fonts and download happy-dom cannot give.
import fs from "node:fs/promises";
import { expect, type Locator, type Page } from "@playwright/test";

const PNG_SIGNATURE = "89504e470d0a1a0a";

/** Makes the browser answer a share the way a player does who closes the sheet, or not have one. */
export async function setShareSheet(page: Page, sheet: "none" | "closed"): Promise<void> {
  await page.evaluate((kind) => {
    Object.defineProperty(navigator, "canShare", { configurable: true, value: () => kind === "closed" });
    Object.defineProperty(navigator, "share", {
      configurable: true,
      value: () => {
        document.body.dataset.shared = "yes";
        return Promise.reject(new DOMException("closed", "AbortError"));
      },
    });
  }, sheet);
}

/** Taps `button` and checks the file that lands: a real PNG, 1080 across and taller than `minHeight`. */
export async function expectPictureSaved(
  page: Page,
  button: Locator,
  picture: { name: RegExp; minHeight: number },
): Promise<void> {
  const sent: string[] = [];
  page.on("request", (request) => {
    if (request.method() !== "GET") sent.push(request.url());
  });
  const [download] = await Promise.all([page.waitForEvent("download"), button.click()]);
  expect(download.suggestedFilename()).toMatch(picture.name);
  const png = await fs.readFile(await download.path());
  expect(png.subarray(0, 8).toString("hex")).toBe(PNG_SIGNATURE);
  expect(png.readUInt32BE(16)).toBe(1080);
  expect(png.readUInt32BE(20)).toBeGreaterThan(picture.minHeight);
  // The picture is made on the phone: nothing goes up.
  expect(sent).toEqual([]);
}
