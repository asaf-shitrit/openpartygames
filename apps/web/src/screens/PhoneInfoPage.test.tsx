import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { LocaleProvider } from "@opg/i18n";
import { PhoneInfoPage } from "./PhoneInfoPage";

afterEach(cleanup);

describe("PhoneInfoPage", () => {
  it("draws the heading, each card's title, lines and note, and a card's link", () => {
    const { container } = render(
      <LocaleProvider>
        <PhoneInfoPage
          heading="Things"
          cards={[
            { title: "First", lines: ["one", "two"], note: "a note" },
            { title: "Second", lines: ["three"], link: { href: "https://x.test", label: "Go" } },
          ]}
        />
      </LocaleProvider>,
    );
    expect(screen.getByRole("heading", { level: 1, name: "Things" })).toBeTruthy();
    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual([
      "First",
      "Second",
    ]);
    expect(screen.getByText("two")).toBeTruthy();
    expect(screen.getByText("a note")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Go" }).getAttribute("href")).toBe("https://x.test");
    expect(screen.getAllByRole("link")).toHaveLength(1);
    expect(container.querySelector(".opg-grid-phone")).not.toBeNull();
  });
});
