import { describe, expect, it } from "vitest";
import { roomCodeFromInput } from "./room-code-input";

describe("roomCodeFromInput", () => {
  it("upper-cases typed letters and keeps at most four", () => {
    expect(roomCodeFromInput("bk")).toBe("BK");
    expect(roomCodeFromInput("BKTZQ")).toBe("BKTZ");
  });

  it("drops spaces and other stray characters around a pasted code", () => {
    expect(roomCodeFromInput(" BBXR")).toBe("BBXR");
    expect(roomCodeFromInput("BBXR \n")).toBe("BBXR");
    expect(roomCodeFromInput("bb-xr")).toBe("BBXR");
  });

  it("takes the code from a pasted invite link", () => {
    expect(roomCodeFromInput("http://localhost:5173/BBXR")).toBe("BBXR");
    expect(roomCodeFromInput(" https://example.com/bbxr/ ")).toBe("BBXR");
    expect(roomCodeFromInput("https://example.com/host/BBXR?x=1#top")).toBe("BBXR");
  });

  it("gives nothing for a link with no room code in it", () => {
    expect(roomCodeFromInput("http://localhost:5173/")).toBe("");
    expect(roomCodeFromInput("https://example.com/join")).toBe("");
  });
});
