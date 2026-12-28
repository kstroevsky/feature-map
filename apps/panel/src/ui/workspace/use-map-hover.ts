import { useEffect, useRef, useState } from "preact/hooks";

const WAIT = { tile: 90, nextTile: 15, area: 160, nextArea: 30, leave: 60 };
/** A pointer that stays this long asks for the lines too. */
const REST = 280;

/** Which tile or area title the pointer or the keyboard rests on, after a short wait so that crossing the map is calm. */
export function useMapHover() {
  const [at, setAt] = useState({ tile: "", area: "", resting: false });
  const now = useRef(at);
  const aim = useRef("");
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const stop = () => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
  };
  useEffect(() => stop, []);
  const show = (next: typeof at) => {
    const last = now.current;
    if (
      last.tile === next.tile &&
      last.area === next.area &&
      last.resting === next.resting
    ) {
      return;
    }
    now.current = next;
    setAt(next);
  };
  const enter = (tile: string, area: string) => {
    if (aim.current === tile + "|" + area) return;
    aim.current = tile + "|" + area;
    stop();
    const wait = tile
      ? now.current.tile
        ? WAIT.nextTile
        : WAIT.tile
      : area
        ? now.current.area
          ? WAIT.nextArea
          : WAIT.area
        : WAIT.leave;
    timers.current.push(
      setTimeout(() => show({ tile, area, resting: false }), wait),
    );
    if (tile) {
      timers.current.push(
        setTimeout(() => show({ tile, area, resting: true }), REST),
      );
    }
  };
  return { ...at, enter };
}
