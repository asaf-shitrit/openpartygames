// People leaving and coming back mid-game: the cases that decide whether a room gets to the end
// of a game at all. A player, the VIP or the TV goes away for good (their browser context is
// closed, so the socket closes the way a closed tab's does), or a phone arrives while a game is
// already running. Most Likely To carries every case: its vote is one tap per phone and its
// timer is 30s, so "the room moved on well before the timer" is a sharp assertion that the
// left-player grace (packages/sdk/src/grace.ts) actually fired.
import { expect, test, type Page } from "@playwright/test";
import {
  expectTvLobby,
  findVip,
  joinPhone,
  joinPhones,
  newPhonePage,
  startGame,
  startRoom,
  startRoomFromPhone,
  type Phone,
} from "./harness";

// MLT's VOTE_MS is 30s. LEFT_PLAYER_GRACE_MS is 8s, so a vote that only waits on a departed
// player closes about 8s after the last connected vote; 20s leaves room for a slow runner while
// staying well clear of the full timer.
const VOTE_CLOSES_WITHIN_MS = 20_000;
// VIP_GRACE_MS is 60s; the crown moves on the next alarm after it.
const CROWN_MOVES_WITHIN_MS = 90_000;

async function startMostLikelyTo(tv: Page, names: string[], browser: Parameters<typeof joinPhones>[0]) {
  const code = await startRoom(tv);
  await expectTvLobby(tv, code);
  const phones = await joinPhones(browser, tv, code, names);
  const vip = await findVip(phones);
  await startGame(vip.page, "Most Likely To");
  await expect(tv.getByText("Vote for anyone, even yourself")).toBeVisible({ timeout: 45_000 });
  return { code, phones, vip };
}

/** Picks the top row and locks in. */
async function lockVote(phone: Phone): Promise<void> {
  await phone.page.getByRole("button", { name: /'s avatar/ }).first().click();
  await phone.page.getByRole("button", { name: /Lock in vote/ }).click();
}

async function anyShows(phones: Phone[], name: string): Promise<boolean> {
  const shown = await Promise.all(
    phones.map((phone) => phone.page.getByRole("button", { name }).isVisible()),
  );
  return shown.includes(true);
}

async function closeAll(phones: Phone[]): Promise<void> {
  await Promise.all(phones.map((phone) => phone.context.close()));
}

test("a player who closes their tab for good does not hold up the vote", async ({ page, browser }) => {
  const { phones } = await startMostLikelyTo(page, ["Ava", "Ben", "Cleo", "Dan"], browser);
  const dan = phones.find((phone) => phone.name === "Dan");
  if (dan === undefined) throw new Error("Dan never joined");
  const rest = phones.filter((phone) => phone !== dan);

  await dan.context.close();
  await Promise.all(rest.map((phone) => lockVote(phone)));

  await expect(page.getByText("Most likely!").first()).toBeVisible({ timeout: VOTE_CLOSES_WITHIN_MS });
  await closeAll(rest);
});

test("the VIP leaves for good mid-game and the crown moves to someone still here", async ({
  page,
  browser,
}) => {
  const { phones, vip } = await startMostLikelyTo(page, ["Ava", "Ben", "Cleo", "Dan"], browser);
  const rest = phones.filter((phone) => phone !== vip);

  await vip.context.close();
  await Promise.all(rest.map((phone) => lockVote(phone)));
  await expect(page.getByText("Most likely!").first()).toBeVisible({ timeout: VOTE_CLOSES_WITHIN_MS });

  // Without a new VIP nobody could skip a stuck phase or end the game.
  await expect
    .poll(() => anyShows(rest, "End game"), { timeout: CROWN_MOVES_WITHIN_MS, intervals: [1000] })
    .toBe(true);
  const claims = await Promise.all(
    rest.map(async (phone) => ({ phone, crowned: await phone.page.getByRole("button", { name: "End game" }).isVisible() })),
  );
  const newVip = claims.find((claim) => claim.crowned)?.phone;
  if (newVip === undefined) throw new Error("no phone took the crown");
  await newVip.page.getByRole("button", { name: "End game" }).click();
  await newVip.page.getByRole("button", { name: "Yes, end it" }).click();
  await expect(page.locator(".opg-marker").filter({ hasText: "Final scores" })).toBeVisible();
  await closeAll(rest);
});

test("with no TV, the phone that started the room leaves and the rest carry on", async ({ browser }) => {
  const { code, starter } = await startRoomFromPhone(browser, "Ava");
  const rest = await Promise.all(["Ben", "Cleo", "Dan"].map((name) => joinPhone(browser, code, name)));
  await startGame(starter.page, "Most Likely To");
  await Promise.all(
    rest.map((phone) =>
      expect(phone.page.getByRole("button", { name: /Lock in vote/ })).toBeVisible({ timeout: 45_000 }),
    ),
  );

  await starter.context.close();
  await Promise.all(rest.map((phone) => lockVote(phone)));
  await Promise.all(
    rest.map((phone) =>
      expect(phone.page.getByText("Most likely!").first()).toBeVisible({ timeout: VOTE_CLOSES_WITHIN_MS }),
    ),
  );
  await expect
    .poll(() => anyShows(rest, "End game"), { timeout: CROWN_MOVES_WITHIN_MS, intervals: [1000] })
    .toBe(true);
  await closeAll(rest);
});

test("the TV reloads mid-vote and lands back on the same game", async ({ page, browser }) => {
  const { phones } = await startMostLikelyTo(page, ["Ava", "Ben", "Cleo"], browser);

  await page.reload();
  await Promise.all(phones.map((phone) => lockVote(phone)));

  await expect(page.getByText("Prompt 1 of 20")).toBeVisible();
  await expect(page.getByText("Most likely!").first()).toBeVisible({ timeout: 45_000 });
  await closeAll(phones);
});

test("the TV closes for good and the phones still play the round", async ({ page, browser }) => {
  const { phones } = await startMostLikelyTo(page, ["Ava", "Ben", "Cleo"], browser);

  await page.close();
  await Promise.all(phones.map((phone) => lockVote(phone)));

  await Promise.all(
    phones.map((phone) =>
      expect(phone.page.getByTestId("reveal-content")).toBeVisible({ timeout: 45_000 }),
    ),
  );
  await closeAll(phones);
});

test("a phone that arrives mid-game waits, then plays the next game", async ({ page, browser }) => {
  const { code, phones, vip } = await startMostLikelyTo(page, ["Ava", "Ben", "Cleo"], browser);

  const { context, page: late } = await newPhonePage(browser);
  await late.goto(`/${code}`);
  await late.getByLabel("Your name").fill("Dan");
  await late.getByRole("button", { name: "Join" }).click();
  // Mid-game, Join seats the phone straight onto the waiting screen: no avatar picker.
  await expect(late.getByText("A game is already running. You'll join when the next one starts.")).toBeVisible();

  await vip.page.getByRole("button", { name: "End game" }).click();
  await vip.page.getByRole("button", { name: "Yes, end it" }).click();
  await vip.page.getByRole("button", { name: "Pick the next game" }).click();
  await startGame(vip.page, "Most Likely To");

  await expect(late.getByRole("button", { name: /Lock in vote/ })).toBeVisible({ timeout: 45_000 });
  await expect(page.getByText("Dan", { exact: true }).first()).toBeVisible();
  await context.close();
  await closeAll(phones);
});
