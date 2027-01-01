import { Limiter } from "../limiter";
import { Refusal } from "../refusal";

const WINDOW = 15 * 60 * 1000;

/**
 * Wrong passwords. Ten from one address stop that address for a name, not the
 * person who has the name. A hundred stop an address, or a name, altogether.
 */
export class Guesses {
  readonly #here: Limiter;
  readonly #name: Limiter;
  readonly #address: Limiter;

  constructor(now: () => number) {
    this.#here = new Limiter(10, WINDOW, now);
    this.#name = new Limiter(100, WINDOW, now);
    this.#address = new Limiter(100, WINDOW, now);
  }

  /**
   * Counted before the check: many guesses sent at once are not free. Returns
   * what to call when the password was right. An unknown address is empty.
   */
  count(name: string, address: string): () => void {
    const here = `${address} ${name}`;
    const counts: Array<[Limiter, string]> = [
      [this.#here, here],
      [this.#name, name],
    ];
    if (address) counts.push([this.#address, address]);
    if (counts.some(([limiter, key]) => limiter.isFull(key))) {
      throw new Refusal(
        "invalid_argument",
        "Too many wrong passwords. Try again in 15 minutes.",
      );
    }
    for (const [limiter, key] of counts) limiter.add(key);
    return () => {
      for (const [limiter, key] of counts) limiter.takeBack(key);
      this.#here.clear(here);
    };
  }
}
