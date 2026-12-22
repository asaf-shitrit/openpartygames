// On a phone with no TV, a reveal ends with one note: how it went for you. It is up for seconds,
// so it has to be in view without a scroll, and the reaction buttons and the VIP's Next share that
// same bottom edge.
import { expect, test } from "@playwright/test";
import { SCREENS } from "../../apps/web/src/dev/screens";

const SIZES = [
  { width: 360, height: 640 },
  { width: 390, height: 844 },
];

const REVEALS = SCREENS.filter(
  (screen) =>
    (["imposter", "most-likely-to"].includes(screen.gameId) &&
      /^Phone \(no-TV\).*(reveal|result)/.test(screen.label)) ||
    screen.label.startsWith("Phone (no-TV): the VIP's Next"),
);

test("there are own-result notes to measure in both games and under Next", () => {
  // Imposter, Most Likely To, and the app's own screens with the VIP's Next.
  expect(new Set(REVEALS.map((screen) => screen.gameId)).size).toBe(3);
  expect(REVEALS.length).toBeGreaterThanOrEqual(10);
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
        const bars = [
          document.querySelector(".opg-reactions")?.closest("section"),
          document.querySelector(".opg-next-frame > :last-child"),
        ];
        const floor = Math.min(
          window.innerHeight,
          ...bars.map((bar) => bar?.getBoundingClientRect().top ?? window.innerHeight),
        );
        const rect = el.getBoundingClientRect();
        return { top: rect.top, below: floor - rect.bottom };
      });
      expect(gap.top, "top").toBeGreaterThanOrEqual(0);
      expect(gap.below, "room above the buttons or the screen edge").toBeGreaterThanOrEqual(-0.5);
    });
  }
}
