// Remembers which wake the room's one alarm is booked for, so booking it again is free.
//
// Setting a Durable Object alarm is a storage write, billed like any other, and the room asks
// for its next wake after every message. Most messages do not move it.
//
// The memory is only ever a reason to skip a write, so it holds nothing it cannot vouch for: a
// new process starts with none, because it never saw the booking, and a ring clears it, because
// the platform takes an alarm off storage before it calls the handler.

/** The slice of Durable Object storage this needs. */
export interface AlarmStorage {
  setAlarm(at: number): Promise<void>;
  deleteAlarm(): Promise<void>;
}

/** When the room must next wake. */
export interface Wake {
  at: number;
  /**
   * True for a wake that is only a last resort, so any alarm before it will do: it rings, finds
   * nothing due and books the next one. Without this, "two hours from now" would be a new time,
   * and a write, for every message.
   */
  orEarlier: boolean;
}

interface Booking {
  at: number;
  /** The write behind it. Whoever relies on the booking waits for this, and fails with it. */
  written: Promise<void>;
}

export class AlarmBooking {
  private current: Booking | null = null;

  constructor(private readonly storage: AlarmStorage) {}

  /** Makes sure an alarm is booked for `wake`, writing only when the booked one will not do. */
  async book(wake: Wake, now: number): Promise<void> {
    const booking = this.standing(wake, now) ?? this.replace(wake.at);
    try {
      await booking.written;
    } catch (error) {
      if (this.current === booking) this.current = null;
      throw error;
    }
  }

  /** The alarm rang, so storage holds none until the next `book`. */
  rang(): void {
    this.current = null;
  }

  async cancel(): Promise<void> {
    this.current = null;
    await this.storage.deleteAlarm();
  }

  /** The booking that already covers `wake`. One whose time has passed may be gone: it never does. */
  private standing(wake: Wake, now: number): Booking | null {
    const booking = this.current;
    if (booking === null || booking.at <= now) return null;
    const covers = wake.orEarlier ? booking.at <= wake.at : booking.at === wake.at;
    return covers ? booking : null;
  }

  private replace(at: number): Booking {
    // Remembered before the write lands: an event that runs meanwhile must compare with this
    // booking, not with the one it is replacing.
    this.current = { at, written: this.storage.setAlarm(at) };
    return this.current;
  }
}
