import { useState } from "react";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { LocaleProvider } from "@opg/i18n";
import { FlipCard } from "@opg/ui";
import { preloadGameUi } from "../games";
import { playSteps } from "./play-steps";
import { ScreenGallery } from "./ScreenGallery";
import { SCREENS } from "./screens";

const LOAD_TIMEOUT_MS = 60_000;
vi.setConfig({ testTimeout: LOAD_TIMEOUT_MS });

afterEach(cleanup);

function Form() {
  const [picked, setPicked] = useState("nobody");
  const [text, setText] = useState("");
  const [flipped, setFlipped] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setPicked("Maya")}>Maya</button>
      <button type="button" onClick={() => setPicked("Priya")}>Priya</button>
      <input value={text} onChange={(event) => setText(event.target.value)} />
      <textarea aria-label="note" defaultValue="" />
      <FlipCard
        label="card"
        flipped={flipped}
        onFlip={() => setFlipped(true)}
        back={<span>back</span>}
        front={<span>front</span>}
      />
      <output>{`${picked} / ${text}`}</output>
    </>
  );
}

describe("playSteps", () => {
  it("presses the control holding the text, then types into the first field", async () => {
    render(<Form />);
    await playSteps([{ press: "button", text: "Priya" }, { type: "horse" }]);
    expect(screen.getByText("Priya / horse")).toBeTruthy();
  });

  it("types into the field it is pointed at", async () => {
    render(<Form />);
    await playSteps([{ type: "hello", into: "textarea" }]);
    expect(screen.getByLabelText<HTMLTextAreaElement>("note").value).toBe("hello");
    expect(screen.getByText("nobody /")).toBeTruthy();
  });

  it("turns over a card that listens for the pointer rather than a click", async () => {
    render(<Form />);
    await playSteps([{ press: "[aria-label=card]" }]);
    expect(screen.getByText("front")).toBeTruthy();
  });

  it("throws when a step finds nothing to act on", async () => {
    render(<Form />);
    await expect(playSteps([{ press: "button", text: "Zoe" }])).rejects.toThrow(/Zoe/);
  });

  it("waits for what a step set moving to come to rest, but not for a loop", async () => {
    render(<Form />);
    const page = document.documentElement;
    const loop = page.animate([], { duration: 10, iterations: Infinity });
    // Cancelling it below rejects this promise, which nothing here waits on.
    loop.finished.catch(() => undefined);
    const turn = page.animate([], 80);
    try {
      await playSteps([{ press: "button", text: "Priya" }]);
      expect(turn.playState).toBe("finished");
      expect(loop.playState).toBe("running");
    } finally {
      loop.cancel();
    }
  });

  it("stops once it is cancelled", async () => {
    render(<Form />);
    await playSteps([{ press: "button", text: "Priya" }], () => true);
    expect(screen.getByText("nobody /")).toBeTruthy();
  });
});

describe("ScreenGallery with steps", () => {
  beforeAll(() => preloadGameUi("imposter"), LOAD_TIMEOUT_MS);

  it("signals ready only after the steps have played", async () => {
    const vote = SCREENS.find((each) => each.label === "Phone: Dov vote selecting");
    if (vote?.kind !== "game") throw new Error("the vote preview is gone");
    const original = vote.steps;
    vote.steps = [{ press: "button", text: "Priya" }];
    const pickedWhenReady: boolean[] = [];
    const observer = new MutationObserver(() => {
      if (document.body.dataset.screen === undefined) return;
      pickedWhenReady.push(document.body.textContent?.includes("Your pick") ?? false);
    });
    observer.observe(document.body, { attributes: true, attributeFilter: ["data-screen"] });
    try {
      render(
        <LocaleProvider>
          <ScreenGallery search={`?id=${vote.id}`} />
        </LocaleProvider>,
      );
      await waitFor(() => expect(pickedWhenReady).toEqual([true]), { timeout: 20_000 });
    } finally {
      observer.disconnect();
      vote.steps = original;
    }
  });
});
