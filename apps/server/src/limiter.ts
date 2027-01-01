/** Counts what happened under a key within a time window, in memory. */
export class Limiter {
  readonly #seen = new Map<string, number[]>();

  constructor(
    readonly max: number,
    readonly windowMs: number,
    readonly now: () => number = Date.now,
  ) {}

  isFull(key: string): boolean {
    return this.#recent(key).length >= this.max;
  }

  add(key: string): void {
    const recent = this.#recent(key);
    recent.push(this.now());
    this.#seen.set(key, recent);
    if (this.#seen.size > 10_000) this.#forgetOld();
  }

  clear(key: string): void {
    this.#seen.delete(key);
  }

  #recent(key: string): number[] {
    const since = this.now() - this.windowMs;
    return (this.#seen.get(key) ?? []).filter((at) => at > since);
  }

  #forgetOld(): void {
    for (const key of this.#seen.keys()) {
      if (!this.#recent(key).length) this.#seen.delete(key);
    }
  }
}
