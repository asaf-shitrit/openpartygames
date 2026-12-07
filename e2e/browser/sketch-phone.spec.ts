// Full Sketch Phone game: one TV page plus three phone pages, all real UI, from the first
// written phrase through every chain's replay and vote to the final scores.
import { test } from "@playwright/test";
import {
  expectFinalScores,
  expectTvLobby,
  findVip,
  joinPhones,
  startGame,
  startRoom,
} from "./harness";
import { playSketchPhone } from "./sketch-phone";

test("three phones play a full Sketch Phone game on the TV", async ({ page, browser }) => {
  const code = await startRoom(page);
  await expectTvLobby(page, code);

  const phones = await joinPhones(browser, page, code, ["Ava", "Ben", "Cleo"]);
  const vip = await findVip(phones);
  await startGame(vip.page, "Sketch Phone");

  await playSketchPhone(page, phones, { artists: new Set(["Ava"]) });
  await expectFinalScores(page);

  await Promise.all(phones.map((phone) => phone.context.close()));
});
