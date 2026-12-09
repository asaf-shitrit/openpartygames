// Play-through driving for one full Sketch Phone game through the real phone UI.
//
// Sketch Phone's phones do not move in lockstep: a phone that hands its link in early waits on
// the rest, the replay belongs to whoever owns the chain on the TV, and a vote only shows to a
// player with a link they may vote for. So instead of scripting each phase, every phone runs a
// small loop that does whatever its own screen asks for, until the TV shows the final scores.
// One phone draws its drawings for real with page.mouse so the pointer path, the chunk upload
// and the canvas are exercised; the rest send the squiggle.
import { expect, type Page } from "@playwright/test";
import type { Phone } from "./harness";
import { assertLayout } from "./layout-check";

const POLL_MS = 250;

export interface SketchPlayOptions {
  /** Phones in this set draw a real stroke and tap "I'm done" instead of squiggling. */
  artists?: ReadonlySet<string>;
}

async function visibleEnabled(page: Page, name: string | RegExp): Promise<boolean> {
  const button = page.getByRole("button", { name }).first();
  return (await button.isVisible()) && (await button.isEnabled());
}

async function drawStroke(page: Page): Promise<void> {
  const canvas = page.locator("canvas:visible").first();
  const box = await canvas.boundingBox();
  if (!box) throw new Error("sketch pad canvas has no bounding box");
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  await page.mouse.move(cx - 60, cy - 60);
  await page.mouse.down();
  await page.mouse.move(cx, cy - 10, { steps: 6 });
  await page.mouse.move(cx + 60, cy + 50, { steps: 6 });
  await page.mouse.up();
}

async function writeWords(phone: Phone): Promise<boolean> {
  const field = phone.page.getByRole("textbox", { name: "Write something" });
  if (!(await field.isVisible())) return false;
  if (!(await field.isEditable())) return false;
  await assertLayout(phone.page, "phone", `sketch-phone words (${phone.name})`);
  await field.fill(`words from ${phone.name}`);
  await phone.page.getByRole("button", { name: "Send it" }).click();
  return true;
}

async function draw(phone: Phone, artist: boolean): Promise<boolean> {
  if (!(await visibleEnabled(phone.page, /Can.t draw\? Send a squiggle/))) return false;
  await assertLayout(phone.page, "phone", `sketch-phone draw (${phone.name})`);
  if (!artist) {
    await phone.page.getByRole("button", { name: /Can.t draw\? Send a squiggle/ }).click();
    return true;
  }
  await drawStroke(phone.page);
  await phone.page.getByRole("button", { name: "I'm done" }).click();
  return true;
}

async function vote(phone: Phone): Promise<boolean> {
  const lockIn = phone.page.getByRole("button", { name: "Lock in" });
  if (!(await lockIn.isVisible())) return false;
  // Option rows are the reset-styled buttons; the player's own link is disabled.
  const option = phone.page.locator("button.opg-reset:not([disabled])").first();
  if (!(await option.isVisible())) return false;
  await option.click();
  if (await lockIn.isEnabled()) await lockIn.click();
  return true;
}

async function nextLink(phone: Phone): Promise<boolean> {
  if (!(await visibleEnabled(phone.page, "Next link"))) return false;
  await phone.page.getByRole("button", { name: "Next link" }).click();
  return true;
}

/** One pass over a phone's screen: does the first thing it asks for, if anything. */
async function actOnce(phone: Phone, artist: boolean): Promise<void> {
  if (await writeWords(phone)) return;
  if (await draw(phone, artist)) return;
  if (await vote(phone)) return;
  await nextLink(phone);
}

async function finalScoresUp(tv: Page): Promise<boolean> {
  return tv.locator(".opg-marker").filter({ hasText: "Final scores" }).isVisible();
}

async function playUntilOver(phone: Phone, artist: boolean, over: () => boolean): Promise<void> {
  if (over() || phone.page.isClosed()) return;
  try {
    await actOnce(phone, artist);
  } catch (error) {
    // A screen can change between "is it visible" and the click; the next pass catches up.
    if (!(error instanceof Error) || !/detached|not attached|Timeout|closed/.test(error.message)) throw error;
  }
  await phone.page.waitForTimeout(POLL_MS);
  await playUntilOver(phone, artist, over);
}

async function watchForFinish(tv: Page, state: { over: boolean }): Promise<void> {
  await expect.poll(() => finalScoresUp(tv), { timeout: 600_000, intervals: [500] }).toBe(true);
  state.over = true;
}

/** Plays a whole game from the first write phase until the TV shows the final scores. */
export async function playSketchPhone(
  tv: Page,
  phones: Phone[],
  options: SketchPlayOptions = {},
): Promise<void> {
  await expect(tv.getByText("Everyone is writing")).toBeVisible({ timeout: 45_000 });
  await assertLayout(tv, "tv", "sketch-phone write phase (tv)");
  const state = { over: false };
  const over = () => state.over;
  await Promise.all([
    watchForFinish(tv, state),
    ...phones.map((phone) => playUntilOver(phone, options.artists?.has(phone.name) ?? false, over)),
  ]);
}
