// Reactions and the mid-game joiner's live stage, through real rooms with real taps.
import { expect, test, type Browser, type Page } from "@playwright/test";
import { expectTvLobby, findVip, joinPhones, newPhonePage, startGame, startRoom, startRoomFromPhone, joinPhone } from "./harness";
import type { Phone } from "./harness";
import { assertLayout } from "./layout-check";

/** Everyone picks the first player, which ends the vote and opens the reveal. */
async function lockVotes(phones: Phone[]): Promise<void> {
  await Promise.all(
    phones.map(async ({ page }) => {
      await expect(page.getByRole("button", { name: /Lock in vote/ })).toBeVisible({ timeout: 45_000 });
      await page.locator("button.opg-reset").first().click();
      await page.getByRole("button", { name: /Lock in vote/ }).click();
    }),
  );
}

/** Joins a room whose game has already started: no doodle to pick, straight to waiting. */
async function joinMidGame(browser: Browser, code: string, name: string): Promise<Phone> {
  const { context, page } = await newPhonePage(browser);
  await page.goto(`/${code}`);
  await page.getByLabel("Your name").fill(name);
  await page.getByRole("button", { name: "Join" }).click();
  await expect(page.getByText(`You're in, ${name}!`)).toBeVisible();
  return { name, context, page };
}

function reactButton(page: Page, name: string) {
  return page.getByRole("button", { name, exact: true });
}

test("a joiner watches the reveal live and their reaction lands on the TV", async ({ page: tv, browser }) => {
  const code = await startRoom(tv);
  await expectTvLobby(tv, code);
  const phones = await joinPhones(browser, tv, code, ["Ava", "Ben", "Cleo"]);
  await startGame((await findVip(phones)).page, "Most Likely To");
  await expect(tv.getByText("Prompt 1 of 10")).toBeVisible();

  const late = await joinMidGame(browser, code, "Dee");
  await expect(reactButton(late.page, "Clap")).toHaveCount(0);

  await lockVotes(phones);
  await expect(late.page.getByTestId("stage-verdict-stamp")).toBeVisible({ timeout: 45_000 });
  await reactButton(late.page, "Clap").click();
  await expect(tv.locator('[data-testid="reaction-stamp"] [data-reaction="clap"]')).toBeVisible();
  await assertLayout(late.page, "phone", "joiner's live reveal");
  await assertLayout(tv, "tv", "reveal with a reaction (tv)");

  // The next vote closes both: a joiner is back to the plain waiting screen.
  await expect(reactButton(late.page, "Clap")).toHaveCount(0, { timeout: 45_000 });
  await expect(late.page.getByText("Hang tight until then.")).toBeVisible();

  await Promise.all([...phones, late].map((phone) => phone.context.close()));
});

test("with no TV, a reaction lands on every phone and then rests the buttons", async ({ browser }) => {
  const { code, starter } = await startRoomFromPhone(browser, "Ava");
  const others = await Promise.all([joinPhone(browser, code, "Ben"), joinPhone(browser, code, "Cleo")]);
  const phones = [starter, ...others];
  await startGame((await findVip(phones)).page, "Most Likely To");
  await lockVotes(phones);

  await reactButton(starter.page, "Haha").click({ timeout: 45_000 });
  await Promise.all(
    phones.map(({ page }) => expect(reactButton(page, "Haha").getByTestId("reaction-stamp")).toBeVisible()),
  );
  await expect(reactButton(starter.page, "Sus")).toHaveAttribute("aria-disabled", "true");
  await expect(reactButton(starter.page, "Sus")).toHaveAttribute("aria-disabled", "false");

  await Promise.all(phones.map((phone) => phone.context.close()));
});
