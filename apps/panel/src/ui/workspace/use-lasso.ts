import { useEffect, useRef, useState } from "preact/hooks";

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** A smaller move is a click. */
const SLACK = 4;
const HALF_TILE = 15;
/** Tiles a filter or a list has dimmed are not picked up by a frame drawn over them. */
const LIT = 0.2;

/** Drag over empty space to draw a frame and select the tiles in it. */
export function useLasso(
  boxes: readonly {
    tiles: readonly { id: string; x: number; y: number; opacity: number }[];
  }[],
  onDone: (ids: readonly string[], additive: boolean) => void,
) {
  const [box, setBox] = useState<Box | null>(null);
  const drew = useRef(false);
  const latest = useRef({ boxes, onDone });
  latest.current = { boxes, onDone };
  const end = useRef<(() => void) | null>(null);
  useEffect(() => () => end.current?.(), []);

  const start = (event: PointerEvent) => {
    drew.current = false;
    if (
      event.button !== 0 ||
      event.pointerType === "touch" ||
      (event.target as Element).closest("button")
    ) {
      return;
    }
    const map = event.currentTarget as HTMLElement;
    const place = (e: PointerEvent) => {
      const frame = map.getBoundingClientRect();
      return { x: e.clientX - frame.left, y: e.clientY - frame.top };
    };
    const from = place(event);
    let drawn: Box | null = null;
    const move = (e: PointerEvent) => {
      const to = place(e);
      const w = Math.abs(to.x - from.x);
      const h = Math.abs(to.y - from.y);
      if (!drawn && Math.hypot(w, h) < SLACK) return;
      e.preventDefault();
      drew.current = true;
      drawn = { x: Math.min(from.x, to.x), y: Math.min(from.y, to.y), w, h };
      setBox(drawn);
    };
    const stop = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", stop);
      end.current = null;
      setBox(null);
    };
    const up = (e: PointerEvent) => {
      const area = drawn;
      stop();
      if (!area) return;
      const ids = latest.current.boxes
        .flatMap((x) => x.tiles)
        .filter(
          (tile) =>
            tile.opacity > LIT &&
            tile.x + HALF_TILE >= area.x &&
            tile.x + HALF_TILE <= area.x + area.w &&
            tile.y + HALF_TILE >= area.y &&
            tile.y + HALF_TILE <= area.y + area.h,
        )
        .map((tile) => tile.id);
      latest.current.onDone(ids, e.shiftKey || e.metaKey || e.ctrlKey);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", stop);
    end.current = stop;
  };

  /** The browser sends a click after the drag; it must not count as a click on empty space. */
  const justDrew = () => {
    const was = drew.current;
    drew.current = false;
    return was;
  };
  return { box, start, justDrew };
}
