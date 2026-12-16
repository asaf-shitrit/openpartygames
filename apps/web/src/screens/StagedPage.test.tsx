import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { StagedPage, stageTooSmall } from "./StagedPage";

const initial = { width: window.innerWidth, height: window.innerHeight };

function setViewport(width: number, height: number): void {
  window.innerWidth = width;
  window.innerHeight = height;
}

beforeEach(() => setViewport(1920, 1080));

afterEach(() => {
  cleanup();
  setViewport(initial.width, initial.height);
});

describe("stageTooSmall", () => {
  it("keeps the stage on a TV, a laptop and a landscape tablet", () => {
    expect(stageTooSmall(1920, 1080)).toBe(false);
    expect(stageTooSmall(1366, 768)).toBe(false);
    expect(stageTooSmall(1024, 768)).toBe(false);
    expect(stageTooSmall(960, 540)).toBe(false);
  });

  it("gives up the stage on a portrait tablet, a phone and a short window", () => {
    expect(stageTooSmall(768, 1024)).toBe(true);
    expect(stageTooSmall(393, 851)).toBe(true);
    expect(stageTooSmall(932, 430)).toBe(true);
    expect(stageTooSmall(1600, 500)).toBe(true);
  });
});

describe("StagedPage", () => {
  it("draws the TV page on the stage when the stage is big enough", () => {
    const { container } = render(<StagedPage tv={<p>tv</p>} phone={<p>phone</p>} />);
    expect(container.querySelector(".opg-grid-tv")?.textContent).toBe("tv");
    expect(screen.queryByText("phone")).toBeNull();
  });

  it("draws the phone page, with no stage, on a phone-width viewport", () => {
    setViewport(393, 851);
    const { container } = render(<StagedPage tv={<p>tv</p>} phone={<p>phone</p>} />);
    expect(container.querySelector(".opg-grid-tv")).toBeNull();
    expect(screen.getByText("phone")).toBeTruthy();
  });

  it("swaps layouts when the viewport crosses the floor", () => {
    render(<StagedPage tv={<p>tv</p>} phone={<p>phone</p>} />);
    setViewport(768, 1024);
    act(() => {
      fireEvent(window, new Event("resize"));
    });
    expect(screen.getByText("phone")).toBeTruthy();
    expect(screen.queryByText("tv")).toBeNull();
  });
});
