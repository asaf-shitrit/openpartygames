// Estimates how long one game keeps its Durable Object billable.
//
// Cloudflare bills a hibernatable object only while it handles an event. Waiting between
// events is free, even in the ten seconds before the object sleeps:
// https://developers.cloudflare.com/durable-objects/platform/pricing/#when-does-a-durable-object-incur-duration-charges
//
// The object cannot read that number, so this adds up two things it can see:
//   - the clock time during which at least one event was being handled, and
//   - EVENT_COST_MS for each event, because a deployed Worker's clock only moves on I/O
//     and running code looks like no time at all.
//
// The tally is saved inside the room snapshot, which is written anyway, so it costs no extra
// write. Whatever happened after the last snapshot is lost when the object sleeps, so an
// event or so can go missing per sleep.

/**
 * What one event costs beyond the time the clock shows. This is the 10 ms per message in
 * Cloudflare's own hibernation pricing example, not a measurement of this Worker. Local runs
 * handle most events in far less, so this part of the estimate is likely to be high.
 */
export const EVENT_COST_MS = 10;

/** The running count for one game, as saved next to the room. */
export interface AwakeTally {
  ms: number;
  /** True once a restart may have lost part of the count. */
  partial: boolean;
}

/** What a finished game records. The estimate is null when the count is not whole. */
export interface AwakeEstimate {
  awakeEstimateMs: number | null;
  awakePartial: boolean;
}

export class AwakeMeter {
  /** Null until this room's first game starts, and for a room saved before games were metered. */
  private tally: AwakeTally | null;
  /** Events being handled right now. They overlap at awaits and are billed once. */
  private running = 0;
  private busySince = 0;
  private startWasInterrupted = false;

  /** True when this process is the first to know the count is broken, so it must be saved. */
  readonly newlyPartial: boolean;

  /**
   * `restarted` tells a restart from a sleep: sockets outlive hibernation, and a restart drops
   * them all. A sleeping room nobody is connected to looks the same and also counts as partial.
   */
  constructor(
    private readonly now: () => number,
    saved: AwakeTally | undefined,
    restarted: boolean,
  ) {
    this.tally = saved
      ? { ms: saved.ms, partial: saved.partial || restarted }
      : null;
    this.newlyPartial = restarted && saved !== undefined && !saved.partial;
  }

  /** Counts one event that finishes without waiting for anything. */
  countEvent(): void {
    if (this.tally) this.tally.ms += EVENT_COST_MS;
  }

  /** Counts one event for as long as it is being handled. */
  async during(handle: () => Promise<void>): Promise<void> {
    this.countEvent();
    if (this.running === 0) this.busySince = this.now();
    this.running += 1;
    try {
      await handle();
    } finally {
      this.settle();
      this.running -= 1;
    }
  }

  /** The start about to be resumed lost its first attempt to a restart. */
  startInterrupted(): void {
    this.startWasInterrupted = true;
  }

  /** A game is starting: its content load is the first thing it pays for. */
  begin(): void {
    this.busySince = this.now();
    this.tally = { ms: EVENT_COST_MS, partial: this.startWasInterrupted };
    this.startWasInterrupted = false;
  }

  /** The count so far, to save with the room. */
  saved(): AwakeTally | undefined {
    this.settle();
    return this.tally ? { ...this.tally } : undefined;
  }

  /** Ends the game's count. */
  finish(): AwakeEstimate {
    const tally = this.saved();
    this.tally = null;
    if (!tally || tally.partial)
      return { awakeEstimateMs: null, awakePartial: true };
    return { awakeEstimateMs: tally.ms, awakePartial: false };
  }

  /** Moves the clock time since the last look into the tally. */
  private settle(): void {
    if (this.running === 0) return;
    const now = this.now();
    if (this.tally) this.tally.ms += Math.max(0, now - this.busySince);
    this.busySince = now;
  }
}
