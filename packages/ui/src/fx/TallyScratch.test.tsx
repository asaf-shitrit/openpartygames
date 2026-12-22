import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { TallyScratch } from "./TallyScratch";

afterEach(cleanup);

describe("TallyScratch", () => {
  it("renders only the drawn marks but sizes the svg for the full count", () => {
    const { container } = render(<TallyScratch count={5} drawn={2} />);
    expect(container.querySelectorAll("path")).toHaveLength(2);
    expect(container.querySelector("svg")?.getAttribute("width")).toBe("100");
  });

  it("shrinks whole marks, not stubs of them, when it is drawn small", () => {
    const { container } = render(<TallyScratch count={4} drawn={4} size={28} />);
    const svg = container.querySelector("svg");
    expect(svg?.getAttribute("width")).toBe("40");
    expect(svg?.getAttribute("height")).toBe("28");
    expect(svg?.getAttribute("viewBox")).toBe("0 0 80 56");
  });

  it("renders marks present at mount without the draw class", () => {
    const { container } = render(<TallyScratch count={5} drawn={2} />);
    const paths = container.querySelectorAll("path");
    expect(paths[0]?.getAttribute("class")).toBeNull();
    expect(paths[0]?.getAttribute("pathLength")).toBeNull();
    expect(paths[1]?.getAttribute("class")).toBeNull();
  });

  it("draws marks that appear after mount", () => {
    const { container, rerender } = render(
      <TallyScratch count={5} drawn={1} />,
    );
    rerender(<TallyScratch count={5} drawn={3} />);
    const paths = container.querySelectorAll("path");
    expect(paths).toHaveLength(3);
    expect(paths[0]?.getAttribute("class")).toBeNull();
    expect(paths[1]?.getAttribute("class")).toBe("opg-draw");
    expect(paths[2]?.getAttribute("class")).toBe("opg-draw");
    expect(paths[1]?.getAttribute("pathLength")).toBe("1");
  });

  it("labels the tally with the drawn count by default", () => {
    render(<TallyScratch count={5} drawn={2} />);
    expect(screen.getByLabelText("2 votes")).toBeTruthy();
  });

  it("says vote, not votes, for a single mark", () => {
    render(<TallyScratch count={4} drawn={1} />);
    expect(screen.getByLabelText("1 vote")).toBeTruthy();
  });

  it("uses a caller label when given", () => {
    render(<TallyScratch count={5} drawn={2} label="Two votes so far" />);
    expect(screen.getByLabelText("Two votes so far")).toBeTruthy();
  });

  it("clamps drawn to the count", () => {
    const { container } = render(<TallyScratch count={3} drawn={9} />);
    expect(container.querySelectorAll("path")).toHaveLength(3);
    expect(container.querySelector("svg")?.getAttribute("aria-label")).toBe(
      "3 votes",
    );
  });

  it("renders nothing drawn for a negative count of marks", () => {
    const { container } = render(<TallyScratch count={3} drawn={-2} />);
    expect(container.querySelectorAll("path")).toHaveLength(0);
  });

  it("uses the requested stroke color", () => {
    const { container } = render(
      <TallyScratch count={2} drawn={1} color="#D7372B" />,
    );
    expect(container.querySelector("svg")?.getAttribute("stroke")).toBe(
      "#D7372B",
    );
  });
});
