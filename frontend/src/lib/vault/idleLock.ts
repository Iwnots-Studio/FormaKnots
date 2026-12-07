/** Pure idle timer for auto-lock; clock injectable for tests. */

export interface Clock {
  now(): number;
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}

const realClock: Clock = {
  now: () => Date.now(),
  setTimeout: (fn, ms) => globalThis.setTimeout(fn, ms),
  clearTimeout: (h) => globalThis.clearTimeout(h as ReturnType<typeof setTimeout>),
};

export class IdleLockTimer {
  private handle: unknown = null;
  private deadline: number | null = null;

  constructor(
    private timeoutMs: number,
    private readonly onLock: () => void,
    private readonly clock: Clock = realClock
  ) {}

  /** (Re)start the countdown; call on every user interaction while unlocked. */
  touch(): void {
    this.cancel();
    this.deadline = this.clock.now() + this.timeoutMs;
    this.handle = this.clock.setTimeout(() => this.fire(), this.timeoutMs);
  }

  /** Shorten the deadline (e.g. app went to background) without extending a sooner one. */
  lockWithin(ms: number): void {
    const target = this.clock.now() + ms;
    if (this.deadline !== null && this.deadline <= target) return;
    this.cancel();
    this.deadline = target;
    this.handle = this.clock.setTimeout(() => this.fire(), ms);
  }

  setTimeoutMs(ms: number): void {
    this.timeoutMs = ms;
    if (this.deadline !== null) this.touch();
  }

  remainingMs(): number | null {
    return this.deadline === null ? null : Math.max(0, this.deadline - this.clock.now());
  }

  cancel(): void {
    if (this.handle !== null) this.clock.clearTimeout(this.handle);
    this.handle = null;
    this.deadline = null;
  }

  private fire(): void {
    this.handle = null;
    this.deadline = null;
    this.onLock();
  }
}
