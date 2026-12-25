// The VIP's controls: the lobby's length and pace, then in a game skip the current phase, move a
// landed reveal on, and end the game.
import { expect, test, type Page } from "@playwright/test";
import { REVEAL_LANDED_MS } from "../../games/most-likely-to/src/state";
import {
  expectTvLobby,
  findVip,
  joinPhones,
  startGame,
  startRoom,
} from "./harness";
import { assertLayout } from "./layout-check";

test("the VIP skips a phase and ends the game for everyone", async ({
  page,
  browser,
}) => {
  const code = await startRoom(page);
  await expectTvLobby(page, code);

  const phones = await joinPhones(browser, page, code, ["Ava", "Ben", "Cleo"]);
  const vip = await findVip(phones);
  await startGame(vip.page, "Real or Nah");

  await expect(
    page.getByText("Write a believable lie on your phone"),
  ).toBeVisible();
  await vip.page.getByRole("button", { name: "Skip this part" }).click();
  await expect(page.getByText("Which one is real?")).toBeVisible();

  await vip.page.getByRole("button", { name: "End game" }).click();
  await vip.page.getByRole("button", { name: "Yes, end it" }).click();

  await expect(
    page.locator(".opg-marker").filter({ hasText: "Final scores" }),
  ).toBeVisible();

  // This asserted that the VIP was back on their controls the instant the game ended. That was
  // true because the finale and the controls rendered as siblings on one 200dvh column, so
  // "You're the VIP" was on the page — below the fold, under a page seam a phone cannot show.
  // The finale now owns the screen until the VIP taps out of it, which is the whole point: the
  // picker used to race ahead and land on top of the crown. So the way back is a tap, and this
  // walks it rather than asserting the state that tap exists to reach.
  await vip.page
    .getByRole("button", { name: "Pick the next game" })
    .click();
  await expect(vip.page.getByText("You're the VIP")).toBeVisible();

  await Promise.all(phones.map((phone) => phone.context.close()));
});

/** One of the lobby's two-answer rows, such as Length. */
function roomOption(vip: Page, row: string, answer: string) {
  return vip.getByRole("group", { name: row }).getByRole("button", { name: answer });
}

/**
 * The Next button even while it is hidden. The VIP's is in the page from the start of the reveal,
 * so a phone with none, hidden or not, is one that never gets it.
 */
function mountedNext(phone: Page) {
  return phone.getByRole("button", { name: "Next", exact: true, includeHidden: true });
}

test("the VIP sets a quick, relaxed game and moves a landed reveal on with Next", async ({ page, browser }) => {
  const code = await startRoom(page);
  await expectTvLobby(page, code);
  const phones = await joinPhones(browser, page, code, ["Ava", "Ben", "Cleo"]);
  const vip = await findVip(phones);
  const others = phones.filter((phone) => phone !== vip);

  await roomOption(vip.page, "Length", "Quick").click();
  await roomOption(vip.page, "Pace", "Relaxed").click();
  await expect(roomOption(vip.page, "Length", "Quick")).toHaveAttribute("aria-pressed", "true");
  await expect(roomOption(vip.page, "Pace", "Relaxed")).toHaveAttribute("aria-pressed", "true");
  await startGame(vip.page, "Most Likely To");

  // What the options change: 6 prompts instead of 10, and 45 seconds to vote instead of 30.
  await expect(page.getByText("Prompt 1 of 6")).toBeVisible();
  await expect(page.getByRole("timer")).toContainText(/0:(3[1-9]|4\d)/);

  const next = vip.page.getByRole("button", { name: "Next", exact: true });
  await expect(mountedNext(vip.page)).toHaveCount(0);

  const beforeReveal = Date.now();
  await vip.page.getByRole("button", { name: "Skip this part" }).click();
  await expect(mountedNext(vip.page)).toHaveCount(1);
  await expect(next).toBeHidden();
  // Timed from before the reveal began, so a slow machine can only make the wait longer.
  await expect(next).toBeVisible();
  expect(Date.now() - beforeReveal).toBeGreaterThanOrEqual(REVEAL_LANDED_MS);
  await assertLayout(vip.page, "phone", "most-likely-to reveal with Next (VIP)");
  await Promise.all(
    others.map(async (phone) => {
      await expect(phone.page.getByTestId("reveal-content")).toBeVisible();
      await expect(mountedNext(phone.page)).toHaveCount(0);
    }),
  );

  // Both taps in one go: between the clicks of a `dblclick` the room could answer, and the second
  // would land on nothing.
  await next.evaluate((button: HTMLElement) => {
    button.click();
    button.click();
  });
  // The VIP's vote follows both taps down one socket. Had the second skipped as well, round 2's
  // vote would be over and this one could only count in round 3.
  await vip.page.getByRole("button", { name: /'s avatar/ }).first().click();
  await vip.page.getByRole("button", { name: /Lock in vote/ }).click();
  await expect(page.getByText("1 of 3 voted")).toBeVisible();
  await expect(page.getByText("Prompt 2 of 6")).toBeVisible();
  await Promise.all(phones.map((phone) => expect(mountedNext(phone.page)).toHaveCount(0)));

  await Promise.all(phones.map((phone) => phone.context.close()));
});

test("a removed player who reloads gets a clean join form, not a name error", async ({
  page,
  browser,
}) => {
  const code = await startRoom(page);
  await expectTvLobby(page, code);

  const phones = await joinPhones(browser, page, code, ["Ava", "Ben", "Cleo"]);
  const vip = await findVip(phones);
  const victim = phones.find((phone) => phone !== vip);
  if (!victim) throw new Error("expected a non-VIP phone");

  await vip.page.getByRole("button", { name: `Kick ${victim.name}` }).click();
  await vip.page.getByRole("button", { name: "Yes, remove" }).click();
  await expect(victim.page.getByText("You were removed")).toBeVisible();

  // The saved token no longer matches a seat, so the reload's socket joins with no name.
  await victim.page.reload();
  await expect(victim.page.getByLabel("Your name")).toBeVisible();
  await victim.page.waitForTimeout(1500);
  await expect(victim.page.getByText(/Names are 1/)).toHaveCount(0);

  await Promise.all(phones.map((phone) => phone.context.close()));
});
