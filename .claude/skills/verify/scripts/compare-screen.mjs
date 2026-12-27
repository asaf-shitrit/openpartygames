#!/usr/bin/env node
// Renders a design artboard and the built screen that implements it, at the same size.
//
//   node .claude/skills/verify/scripts/compare-screen.mjs <artboard>
//   node .claude/skills/verify/scripts/compare-screen.mjs --screen <game>/<index> [--size 390x844]
//   either form also takes --locale en|he and --out <dir>
//
// It starts its own Vite server on a free port and stops it afterwards, so it never talks to a
// dev server another worktree is running.
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { chromium } from "@playwright/test";

const rootDir = fileURLToPath(new URL("../../../..", import.meta.url));
const READY_TIMEOUT_MS = 30_000;

function fail(message) {
  console.error(`compare-screen: ${message}`);
  process.exit(1);
}

function readOptions() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      screen: { type: "string" },
      size: { type: "string" },
      locale: { type: "string" },
      out: { type: "string" },
    },
  });
  const artboard = positionals[0];
  if ((artboard === undefined) === (values.screen === undefined)) {
    fail("pass one artboard name, or --screen <game>/<index>");
  }
  if (artboard !== undefined && values.size !== undefined) {
    fail("an artboard sets its own size; use --size with --screen");
  }
  const size = values.size ?? "390x844";
  if (!/^\d+x\d+$/.test(size)) fail("--size looks like 390x844");
  if (values.locale !== undefined && !["en", "he"].includes(values.locale)) fail("--locale is en or he");
  return { ...values, size, artboard };
}

function findArtboard(name) {
  const canvas = JSON.parse(fs.readFileSync(path.join(rootDir, "design/canvas.json"), "utf8"));
  const bare = (file) => file.toLowerCase().replace(/\.dc\.html$/, "");
  const found = canvas.artboards.find((a) => bare(a.file) === bare(name));
  if (found === undefined) fail(`no artboard called ${name} in design/canvas.json`);
  if (!found.screen) fail(`${name} has no built screen yet ("screen" is null in design/canvas.json)`);
  return found;
}

function freePort() {
  return new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.once("error", reject);
    probe.listen(0, () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });
}

async function startVite(port) {
  const vite = spawn(
    path.join(rootDir, "apps/web/node_modules/.bin/vite"),
    ["--port", String(port), "--strictPort"],
    { cwd: path.join(rootDir, "apps/web"), stdio: "ignore" },
  );
  let stopped = false;
  vite.once("error", () => (stopped = true));
  vite.once("exit", () => (stopped = true));
  const giveUp = Date.now() + READY_TIMEOUT_MS;
  while (Date.now() < giveUp && !stopped) {
    const up = await fetch(`http://localhost:${port}/dev/screens`).then((r) => r.ok, () => false);
    if (up) return vite;
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  vite.kill();
  throw new Error("Vite did not start; is `pnpm install` done?");
}

/** The gallery's index lists every preview as "<id> — <label>". */
async function screenIdFor(page, origin, { game, label }) {
  await page.goto(`${origin}/dev/screens`);
  const links = page.locator('[data-testid="screen-index"] a');
  await links.first().waitFor(); // the gallery is lazy-loaded
  const rows = await links.allTextContents();
  const row = rows.find((text) => text.startsWith(`${game}/`) && text.endsWith(` — ${label}`));
  if (row === undefined) throw new Error(`no preview labelled "${label}" for ${game}`);
  return row.split(" — ")[0];
}

async function shootBuilt(origin, target, file) {
  const browser = await chromium.launch();
  try {
    const context = await browser.newContext({
      viewport: { width: target.width, height: target.height },
      reducedMotion: "reduce",
    });
    await context.addInitScript((locale) => localStorage.setItem("opg:locale", locale), target.locale);
    const page = await context.newPage();
    page.setDefaultTimeout(READY_TIMEOUT_MS);
    const id = target.id ?? (await screenIdFor(page, origin, target.screen));
    await page.goto(`${origin}/dev/screens?id=${encodeURIComponent(id)}`);
    // "attached", not the default "visible": body can have no height of its own here.
    await page.waitForSelector("body[data-screen]", { state: "attached" });
    const missing = page.locator('[data-testid="screen-missing"]');
    if ((await missing.count()) > 0) throw new Error(await missing.innerText());
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: file });
    return id;
  } finally {
    await browser.close();
  }
}

function shootDesign(artboard, file) {
  const script = path.join(rootDir, "scripts/build-design-previews.mjs");
  const { status } = spawnSync("node", [script, "--one", artboard.file, "--out", file], {
    cwd: rootDir,
    stdio: ["ignore", "ignore", "inherit"],
  });
  if (status !== 0) throw new Error(`could not render ${artboard.file}`);
}

function targetFor(options) {
  if (options.artboard === undefined) {
    const [width, height] = options.size.split("x").map(Number);
    return { id: options.screen, width, height, locale: options.locale ?? "en" };
  }
  const artboard = findArtboard(options.artboard);
  // Hebrew artboards are named ...He or ...He360.
  const drawnIn = /He\d*\.dc\.html$/.test(artboard.file) ? "he" : "en";
  return {
    artboard,
    screen: artboard.screen,
    width: artboard.w,
    height: artboard.h,
    locale: options.locale ?? drawnIn,
  };
}

const options = readOptions();
const target = targetFor(options);
const outDir = path.resolve(options.out ?? fs.mkdtempSync(path.join(os.tmpdir(), "opg-compare-")));
fs.mkdirSync(outDir, { recursive: true });

let vite;
try {
  const port = await freePort();
  vite = await startVite(port);
  const built = path.join(outDir, "built.png");
  const id = await shootBuilt(`http://localhost:${port}`, target, built);
  console.log(`screen: ${id} (${target.locale}, ${target.width}x${target.height})`);
  if (target.artboard !== undefined) {
    const design = path.join(outDir, "design.png");
    shootDesign(target.artboard, design);
    console.log(`design: ${design}`);
  }
  console.log(`built:  ${built}`);
} catch (error) {
  console.error(`compare-screen: ${error.message}`);
  process.exitCode = 1;
} finally {
  vite?.kill();
}
