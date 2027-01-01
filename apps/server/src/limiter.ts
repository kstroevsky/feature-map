/** Counts what happened under a key within a time window, in memory. */
export class Limiter {
  readonly #seen = new Map<string, number[]>();
  #added = 0;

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
    // Now and then: looking through all of them each time would itself be a burden.
    this.#added += 1;
    if (this.#added % 1000 === 0) this.#forgetOld();
  }

  /** It turned out not to count. */
  takeBack(key: string): void {
    this.#seen.get(key)?.pop();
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
