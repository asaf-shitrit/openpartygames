import { describe, expect, it } from "vitest";
import { AlarmBooking, type AlarmStorage } from "./alarm-booking";

/** Storage whose writes land, or fail, when the test says so. */
class SlowStorage implements AlarmStorage {
  readonly asked: number[] = [];
  deletions = 0;
  private readonly waiting: { land(): void; fail(): void }[] = [];

  setAlarm(at: number): Promise<void> {
    this.asked.push(at);
    return new Promise((resolve, reject) => {
      this.waiting.push({ land: resolve, fail: () => reject(new Error("disk")) });
    });
  }

  async deleteAlarm(): Promise<void> {
    this.deletions += 1;
  }

  /** The oldest write still in flight. */
  next(): { land(): void; fail(): void } {
    const write = this.waiting.shift();
    if (!write) throw new Error("no write is in flight");
    return write;
  }
}

const exactly = (at: number) => ({ at, orEarlier: false });
const by = (at: number) => ({ at, orEarlier: true });

/** A booking for `at` that has landed. */
async function booked(at: number) {
  const storage = new SlowStorage();
  const alarm = new AlarmBooking(storage);
  const booking = alarm.book(exactly(at), 0);
  storage.next().land();
  await booking;
  return { storage, alarm };
}

describe("AlarmBooking", () => {
  it("writes once for the same time", async () => {
    const { storage, alarm } = await booked(100);
    await alarm.book(exactly(100), 10);
    expect(storage.asked).toEqual([100]);
  });

  it.each([
    ["earlier", 50],
    ["later", 150],
  ])("moves an exact wake to an %s time", async (_which, at) => {
    const { storage, alarm } = await booked(100);
    void alarm.book(exactly(at), 10);
    expect(storage.asked).toEqual([100, at]);
  });

  it("keeps an earlier alarm for a last-resort wake, but never a later one", async () => {
    const { storage, alarm } = await booked(100);
    await alarm.book(by(500), 10);
    expect(storage.asked).toEqual([100]);
    void alarm.book(by(60), 10);
    expect(storage.asked).toEqual([100, 60]);
  });

  it("writes again once the booked time has come", async () => {
    const { storage, alarm } = await booked(100);
    void alarm.book(exactly(100), 100);
    expect(storage.asked).toEqual([100, 100]);
  });

  it("writes again after a ring or a cancel", async () => {
    const { storage, alarm } = await booked(100);
    alarm.rang();
    const again = alarm.book(exactly(100), 10);
    storage.next().land();
    await again;
    await alarm.cancel();
    expect(storage.deletions).toBe(1);
    void alarm.book(exactly(100), 10);
    expect(storage.asked).toEqual([100, 100, 100]);
  });

  it("compares with the booking in flight, not the one it replaces", async () => {
    const { storage, alarm } = await booked(100);
    void alarm.book(exactly(200), 10);
    void alarm.book(exactly(100), 10);
    // Skipping the second because 100 was the last to land would leave the alarm at 200.
    expect(storage.asked).toEqual([100, 200, 100]);
  });

  it("fails everyone who relied on a write that failed, and tries again after", async () => {
    const storage = new SlowStorage();
    const alarm = new AlarmBooking(storage);
    const first = alarm.book(exactly(100), 0);
    const second = alarm.book(exactly(100), 0);
    storage.next().fail();
    await expect(first).rejects.toThrow("disk");
    await expect(second).rejects.toThrow("disk");
    void alarm.book(exactly(100), 0);
    expect(storage.asked).toEqual([100, 100]);
  });
});
