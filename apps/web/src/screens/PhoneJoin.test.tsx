import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LocaleProvider } from "@opg/i18n";
import { PhoneJoin } from "./PhoneJoin";

function stubFetch(handler: () => Promise<Response>): void {
  vi.stubGlobal("fetch", vi.fn<typeof fetch>(handler));
}

function roomInfo(joinable: boolean, inGame = false): Response {
  return Response.json({
    code: "BKTZ",
    exists: true,
    locked: !joinable,
    inGame,
    playerCount: 1,
    joinable,
  });
}

function renderForm(onJoin = vi.fn<(code: string, name: string) => void>()) {
  render(
    <LocaleProvider>
      <PhoneJoin onJoin={onJoin} />
    </LocaleProvider>,
  );
  return { onJoin, user: userEvent.setup() };
}

beforeEach(() => {
  vi.unstubAllGlobals();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("PhoneJoin, in Hebrew", () => {
  it("lays the code boxes out left to right, so the code reads as it was typed", () => {
    window.localStorage.setItem("opg:locale", "he");
    try {
      renderForm();
    } finally {
      window.localStorage.removeItem("opg:locale");
    }
    // The page is RTL; without its own direction the first letter lands in the rightmost box
    // and "BKTZ" paints as "ZTKB". happy-dom has no layout, so assert the direction itself.
    const boxes = document.querySelector(".opg-code-field [aria-hidden='true']");
    expect(boxes?.getAttribute("dir")).toBe("ltr");
  });
});

describe("PhoneJoin", () => {
  it("keeps the whole code when a paste carries a leading space", async () => {
    const { user } = renderForm();
    const field = screen.getByLabelText("Room code");
    await user.click(field);
    await user.paste(" BBXR");
    expect(screen.getByDisplayValue("BBXR")).toBe(field);
  });

  it("takes the code from a pasted invite link", async () => {
    const { user } = renderForm();
    const field = screen.getByLabelText("Room code");
    await user.click(field);
    await user.paste("http://localhost:5173/BBXR");
    expect(screen.getByDisplayValue("BBXR")).toBe(field);
  });

  it("requires a 4-letter room code", async () => {
    const fetchMock = vi.fn<typeof fetch>();
    vi.stubGlobal("fetch", fetchMock);
    const { user } = renderForm();
    await user.click(screen.getByRole("button", { name: /join/i }));
    expect(screen.getByText("Enter the 4-letter room code.")).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("requires a name", async () => {
    const { user } = renderForm();
    await user.type(screen.getByLabelText("Room code"), "BKTZ");
    await user.click(screen.getByRole("button", { name: /join/i }));
    expect(screen.getByText("Enter a name.")).toBeTruthy();
  });

  it("reports a missing room with a sounds-alike hint", async () => {
    stubFetch(async () =>
      Response.json({ error: "not-found" }, { status: 404 }),
    );
    const { user } = renderForm();
    await user.type(screen.getByLabelText("Room code"), "BKTZ");
    await user.type(screen.getByLabelText("Your name"), "Priya");
    await user.click(screen.getByRole("button", { name: /join/i }));
    await waitFor(() =>
      expect(screen.getByText("That room code doesn't exist.")).toBeTruthy(),
    );
    expect(
      screen.getByText(
        "Sounds alike: B/D/P/T/V/Z, M/N, S/F. Ask them to say it again.",
      ),
    ).toBeTruthy();
  });

  it("reports too many tries when the join limiter kicks in", async () => {
    stubFetch(async () =>
      Response.json({ error: "rate-limited" }, { status: 429 }),
    );
    const { user } = renderForm();
    await user.type(screen.getByLabelText("Room code"), "BKTZ");
    await user.type(screen.getByLabelText("Your name"), "Priya");
    await user.click(screen.getByRole("button", { name: /join/i }));
    await waitFor(() =>
      expect(
        screen.getByText("Too many tries. Wait a moment and try again."),
      ).toBeTruthy(),
    );
  });

  it("reports a room that is gone", async () => {
    stubFetch(async () =>
      Response.json({
        code: "BKTZ",
        exists: false,
        locked: false,
        inGame: false,
        playerCount: 0,
        joinable: false,
      }),
    );
    const { user } = renderForm();
    await user.type(screen.getByLabelText("Room code"), "BKTZ");
    await user.type(screen.getByLabelText("Your name"), "Priya");
    await user.click(screen.getByRole("button", { name: /join/i }));
    await waitFor(() =>
      expect(screen.getByText("That room code doesn't exist.")).toBeTruthy(),
    );
  });

  it("reports a full or locked room", async () => {
    stubFetch(async () => roomInfo(false));
    const { user } = renderForm();
    await user.type(screen.getByLabelText("Room code"), "BKTZ");
    await user.type(screen.getByLabelText("Your name"), "Priya");
    await user.click(screen.getByRole("button", { name: /join/i }));
    await waitFor(() =>
      expect(screen.getByText("That room is full or locked.")).toBeTruthy(),
    );
  });

  it("reports an unreachable room", async () => {
    stubFetch(async () => {
      throw new Error("offline");
    });
    const { user } = renderForm();
    await user.type(screen.getByLabelText("Room code"), "BKTZ");
    await user.type(screen.getByLabelText("Your name"), "Priya");
    await user.click(screen.getByRole("button", { name: /join/i }));
    await waitFor(() =>
      expect(
        screen.getByText("Could not reach the room. Check your connection."),
      ).toBeTruthy(),
    );
  });

  it("joins with the normalized code and trimmed name", async () => {
    stubFetch(async () => roomInfo(true));
    const { onJoin, user } = renderForm();
    await user.type(screen.getByLabelText("Room code"), "bktz");
    await user.type(screen.getByLabelText("Your name"), "Priya");
    await user.click(screen.getByRole("button", { name: /join/i }));
    await waitFor(() => expect(onJoin).toHaveBeenCalledWith("BKTZ", "Priya"));
  });

  it("shows a hint line under a parent-supplied error", () => {
    render(
      <LocaleProvider>
        <PhoneJoin
          error="That room code doesn't exist."
          errorHint="Sounds alike: B/D/P/T/V/Z, M/N, S/F. Ask them to say it again."
          onJoin={vi.fn<(code: string, name: string) => void>()}
        />
      </LocaleProvider>,
    );
    expect(screen.getByText("That room code doesn't exist.")).toBeTruthy();
    expect(
      screen.getByText(
        "Sounds alike: B/D/P/T/V/Z, M/N, S/F. Ask them to say it again.",
      ),
    ).toBeTruthy();
  });

  it("announces the error, so a player who submits is told why nothing happened", () => {
    render(
      <LocaleProvider>
        <PhoneJoin
          error="That room code doesn't exist."
          onJoin={vi.fn<(code: string, name: string) => void>()}
        />
      </LocaleProvider>,
    );
    // Focus stays on the button they pressed, so without a live region the failure is silent.
    expect(screen.getByRole("alert").textContent).toContain(
      "That room code doesn't exist.",
    );
  });

  it("shows an error passed by the parent", () => {
    render(
      <LocaleProvider>
        <PhoneJoin
          error="Server said no"
          onJoin={vi.fn<(code: string, name: string) => void>()}
        />
      </LocaleProvider>,
    );
    expect(screen.getByText("Server said no")).toBeTruthy();
  });

  it("disables the button while busy", () => {
    render(
      <LocaleProvider>
        <PhoneJoin busy onJoin={vi.fn<(code: string, name: string) => void>()} />
      </LocaleProvider>,
    );
    expect(screen.getByRole("button", { name: /joining/i })).toHaveProperty(
      "disabled",
      true,
    );
  });

  it("hints where the code comes from without naming a TV", () => {
    renderForm();
    expect(screen.getByText("Ask someone in the room")).toBeTruthy();
    expect(screen.queryByText(/TV/)).toBeNull();
  });

  it("types into the name field when it is clicked, not the room code", async () => {
    const { user } = renderForm();
    const code = screen.getByLabelText("Room code");
    await user.type(code, "BKTZ");
    const name = screen.getByLabelText("Your name");
    await user.click(name);
    await user.type(name, "Maya");
    expect(name).toHaveProperty("value", "Maya");
    expect(code).toHaveProperty("value", "BKTZ");
  });
});
