import { options, type TargetedEvent } from "preact";
import { useLayoutEffect, useState } from "preact/hooks";
/** The few React conveniences the views use, on Preact's public API: event types, a synchronous flush, an external store. */
export type MouseEvent<T extends EventTarget> = TargetedEvent<
  T,
  globalThis.MouseEvent
>;
export type DragEvent<T extends EventTarget> = TargetedEvent<
  T,
  globalThis.DragEvent
>;
export type KeyboardEvent<T extends EventTarget> = TargetedEvent<
  T,
  globalThis.KeyboardEvent
>;
export function flushSync(run: () => void): void {
  const previous = options.debounceRendering;
  let flush: (() => void) | undefined;
  options.debounceRendering = (callback) => {
    flush = callback;
  };
  try {
    run();
    flush?.();
  } finally {
    options.debounceRendering = previous as never;
  }
}
export function useSyncExternalStore<T>(
  subscribe: (run: () => void) => () => void,
  read: () => T,
): T {
  const value = read();
  const [, redraw] = useState(0);
  useLayoutEffect(() => {
    const check = () => {
      if (read() !== value) redraw((n) => n + 1);
    };
    check();
    return subscribe(check);
  }, [subscribe, read, value]);
  return value;
}
