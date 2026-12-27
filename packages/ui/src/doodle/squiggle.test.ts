import { describe, expect, it } from "vitest";
import { doodleSchema, editDoodle, emptyDoodle } from "@opg/sdk";
import { SQUIGGLE_DOODLE } from "./squiggle";

describe("SQUIGGLE_DOODLE", () => {
  it("is a drawing the room takes in one go", () => {
    expect(doodleSchema.safeParse(SQUIGGLE_DOODLE).success).toBe(true);
    expect(editDoodle(emptyDoodle(), { type: "strokes", from: 0, strokes: SQUIGGLE_DOODLE.s })).toEqual(SQUIGGLE_DOODLE);
  });
});
