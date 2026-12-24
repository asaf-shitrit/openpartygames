import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { LocaleProvider } from "@opg/i18n";
import { KeepsakeLabel } from "./KeepsakeLabel";
import type { Keepsake } from "./keepsake-layout";
import { useKeepsake } from "./useKeepsake";

const PICTURE: Keepsake = { gameName: "Game", direction: "ltr", blocks: [] };

function Buttons({ make }: { make: () => Promise<Blob> }) {
  const saver = useKeepsake(make);
  return ["one", "two"].map((id) => (
    <button key={id} type="button" data-testid={id} onClick={() => saver.save(id, PICTURE, `${id}.png`)}>
      <KeepsakeLabel status={saver.statusOf(id)} idle={`Save ${id}`} />
    </button>
  ));
}

function setup(make: () => Promise<Blob>) {
  const spy = vi.fn<() => Promise<Blob>>(make);
  render(
    <LocaleProvider>
      <Buttons make={spy} />
    </LocaleProvider>,
  );
  return spy;
}

const textOf = (id: string) => screen.getByTestId(id).textContent;
const tap = (id: string) => fireEvent.click(screen.getByTestId(id));

const share = vi.fn<() => Promise<void>>();
beforeEach(() => {
  Object.defineProperty(navigator, "canShare", { configurable: true, value: () => true });
  Object.defineProperty(navigator, "share", { configurable: true, value: share });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  Reflect.deleteProperty(navigator, "canShare");
  Reflect.deleteProperty(navigator, "share");
});

describe("useKeepsake", () => {
  it("says how the tapped one is going, then that it is done", async () => {
    share.mockResolvedValue();
    setup(() => Promise.resolve(new Blob()));
    expect(textOf("one")).toBe("Save one");
    tap("one");
    expect(textOf("one")).toBe("Saving…");
    await act(async () => {});
    expect(await screen.findByText("Done")).toBeTruthy();
    expect(textOf("two")).toBe("Save two");
  });

  it("goes back to the start when the player closes the share sheet", async () => {
    share.mockRejectedValue(new DOMException("closed", "AbortError"));
    setup(() => Promise.resolve(new Blob()));
    tap("one");
    expect(await screen.findByText("Save one")).toBeTruthy();
  });

  it("ignores a second tap while a picture is being made", () => {
    const make = setup(() => new Promise(() => {}));
    tap("one");
    tap("two");
    expect(make).toHaveBeenCalledTimes(1);
    expect(textOf("two")).toBe("Save two");
  });

  it("lets another be saved while a share sheet never answers", async () => {
    share.mockReturnValue(new Promise(() => {}));
    const make = setup(() => Promise.resolve(new Blob()));
    tap("one");
    await vi.waitFor(() => expect(share).toHaveBeenCalled());
    tap("two");
    expect(make).toHaveBeenCalledTimes(2);
    expect(textOf("one")).toBe("Save one");
  });

  it("says so when it did not work, and can be tapped again", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    share.mockResolvedValue();
    let tries = 0;
    setup(() => {
      tries += 1;
      return tries === 1 ? Promise.reject(new Error("no canvas")) : Promise.resolve(new Blob());
    });
    tap("one");
    expect(await screen.findByText("Didn't work. Try again")).toBeTruthy();
    tap("one");
    expect(await screen.findByText("Done")).toBeTruthy();
  });
});
