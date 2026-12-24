// Full Sketch Phone game: one TV page plus three phone pages, all real UI, from the first
// written phrase through every chain's replay and vote to the final scores.
import { test } from "@playwright/test";
import { expectPictureSaved, setShareSheet } from "./keepsake";
import type { Phone } from "./harness";
import {
  expectFinalScores,
  expectTvLobby,
  findVip,
  joinPhones,
  startGame,
  startRoom,
} from "./harness";
import { playSketchPhone } from "./sketch-phone";

/** The first chain's favourite, whichever chain it is: up for six seconds, saved within them. */
async function saveAChain({ page }: Phone): Promise<void> {
  await setShareSheet(page, "none");
  const button = page.getByRole("button", { name: "Save chain" });
  await button.waitFor({ timeout: 300_000 });
  await expectPictureSaved(page, button, { name: /^sketch-phone-chain-\d\.png$/, minHeight: 1200 });
}

test("three phones play a full Sketch Phone game on the TV", async ({ page, browser }) => {
  const code = await startRoom(page);
  await expectTvLobby(page, code);

  const phones = await joinPhones(browser, page, code, ["Ava", "Ben", "Cleo"]);
  const vip = await findVip(phones);
  await startGame(vip.page, "Sketch Phone");

  const [saver] = phones;
  if (saver === undefined) throw new Error("missing first phone");
  await Promise.all([playSketchPhone(page, phones, { artists: new Set(["Ava"]) }), saveAChain(saver)]);
  await expectFinalScores(page);

  await Promise.all(phones.map((phone) => phone.context.close()));
});
