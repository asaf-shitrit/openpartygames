// Full Doodle Bluff game: one TV page plus three phone pages, all real UI, plus a reload mid-draw
// to prove the sessionStorage mirror (plan/0003-doodle-bluff.md, "The phone drawing pad", D6).
import { expect, test, type Locator } from "@playwright/test";
import {
  expectFinalScores,
  expectTvLobby,
  findVip,
  joinPhones,
  startGame,
  startRoom,
  type Phone,
} from "./harness";
import { drawOneStroke, joinPhonesForReloadTest, playDoodleBluff } from "./doodle-bluff";
import { expectPictureSaved, setShareSheet } from "./keepsake";
import { assertLayout } from "./layout-check";

/** The gallery's drawings on a phone, each a button that saves it. */
function drawings(phone: Phone): Locator {
  return phone.page.getByRole("button", { name: /'s drawing/ });
}

test("three phones play a full Doodle Bluff game on the TV", async ({
  page,
  browser,
}) => {
  const code = await startRoom(page);
  await expectTvLobby(page, code);

  const phones = await joinPhones(browser, page, code, ["Ava", "Ben", "Cleo"]);
  const vip = await findVip(phones);
  await startGame(vip.page, "Doodle Bluff");

  await playDoodleBluff(page, phones, vip);

  const shownTags = page.getByText(/never shown|Found by/);
  await expect(shownTags).toHaveCount(6);

  // Every phone has the same six drawings, each a button that saves it.
  const [saver, closer] = phones;
  if (saver === undefined || closer === undefined) throw new Error("missing phones");
  await expect(drawings(saver)).toHaveCount(6);
  await assertLayout(saver.page, "phone", "doodle-bluff gallery (phone)");

  await setShareSheet(saver.page, "none");
  await expectPictureSaved(saver.page, drawings(saver).first(), { name: /^doodle-bluff-1\.png$/, minHeight: 1200 });
  await expect(drawings(saver).first()).toContainText("Done");

  // Closing the share sheet is a choice: no file lands, and the drawing can be tapped again.
  let downloads = 0;
  closer.page.on("download", () => {
    downloads += 1;
  });
  await setShareSheet(closer.page, "closed");
  await drawings(closer).first().click();
  await expect(closer.page.locator("body")).toHaveAttribute("data-shared", "yes");
  await expect(drawings(closer).first()).toContainText("Save");
  await expect(drawings(closer).first()).not.toContainText("Saving");
  expect(downloads).toBe(0);

  // The VIP moves on early with the control every phase has.
  await vip.page.getByRole("button", { name: "Skip this part" }).click();
  await expectFinalScores(page);

  await Promise.all(phones.map((phone) => phone.context.close()));
});

test("a phone reloads mid-draw and its strokes survive", async ({
  page,
  browser,
}) => {
  const code = await startRoom(page);
  await expectTvLobby(page, code);

  const phones = await joinPhonesForReloadTest(browser, page, code, [
    "Ava",
    "Ben",
    "Cleo",
  ]);
  const vip = await findVip(phones);
  await startGame(vip.page, "Doodle Bluff");
  await expect(page.getByText("Everyone is drawing")).toBeVisible({
    timeout: 45_000,
  });

  const drawer = phones[0];
  if (!drawer) throw new Error("missing first phone");
  await drawOneStroke(drawer.page);
  await drawer.page.reload();

  await expect(drawer.page.locator("canvas:visible")).toBeVisible({
    timeout: 30_000,
  });
  // The pad states its own stroke count next to the canvas, so the count itself is the
  // assertion — not just that some control came back enabled.
  await expect(drawer.page.getByText(/: 1 stroke so far/)).toBeAttached({
    timeout: 30_000,
  });
  await expect(
    drawer.page.getByRole("button", { name: "Undo" }),
  ).toBeEnabled({ timeout: 30_000 });
  // The state a preview fixture cannot produce: a phone that has just come back from a
  // reload, mid-draw, with its mirrored strokes restored — not a screen anyone mounts fresh.
  await assertLayout(drawer.page, "phone", "doodle-bluff draw phase after a mid-draw reload");

  await Promise.all(phones.map((phone) => phone.context.close()));
});
