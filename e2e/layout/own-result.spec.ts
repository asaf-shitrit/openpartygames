// On a phone with no TV, a reveal ends with one note: how it went for you. It is up for seconds,
// so it has to be in view without a scroll, and the reaction buttons share that same bottom edge.
import { expect, test } from "@playwright/test";
import { SCREENS } from "../../apps/web/src/dev/screens";

const SIZES = [
  { width: 360, height: 640 },
  { width: 390, height: 844 },
];

const REVEALS = SCREENS.filter(
  (screen) =>
    ["imposter", "most-likely-to"].includes(screen.gameId) &&
    /^Phone \(no-TV\).*(reveal|result)/.test(screen.label),
);

test("there are own-result notes to measure in both games", () => {
  expect(new Set(REVEALS.map((screen) => screen.gameId)).size).toBe(2);
  expect(REVEALS.length).toBeGreaterThanOrEqual(8);
});

for (const screen of REVEALS) {
  for (const size of SIZES) {
    test(`${screen.id} keeps your own result in view at ${size.width}x${size.height}`, async ({ page }) => {
      await page.setViewportSize(size);
      await page.goto(`/dev/screens?id=${encodeURIComponent(screen.id)}`);
      await page.waitForFunction((id) => document.body.dataset.screen === id, screen.id);
      await page.evaluate(() => document.fonts.ready);
      const note = page.getByTestId("own-result");
      await expect(note).toHaveCount(1);
      const gap = await note.evaluate((el) => {
        const bar = document.querySelector(".opg-reactions")?.closest("section");
        const floor = bar?.getBoundingClientRect().top ?? window.innerHeight;
        const rect = el.getBoundingClientRect();
        return { top: rect.top, below: floor - rect.bottom };
      });
      expect(gap.top, "top").toBeGreaterThanOrEqual(0);
      expect(gap.below, "room above the reaction buttons or the screen edge").toBeGreaterThanOrEqual(-0.5);
    });
  }
}
