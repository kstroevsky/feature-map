import { useEffect, useRef, useState } from "preact/hooks";

const WAIT = {
  tile: 90,
  nextTile: 15,
  dot: 120,
  area: 160,
  nextArea: 30,
  leave: 60,
};
/** A pointer that stays this long asks for the lines too. */
const REST = 280;

/** Which tile, dot in it or area title the pointer or the keyboard rests on, after a short wait so that crossing the map is calm. */
export function useMapHover() {
  const [at, setAt] = useState({
    tile: "",
    area: "",
    resting: false,
    dot: false,
  });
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
      last.resting === next.resting &&
      last.dot === next.dot
    ) {
      return;
    }
    now.current = next;
    setAt(next);
  };
  const enter = (tile: string, area: string, dot = false) => {
    const next = [tile, area, dot].join("|");
    if (aim.current === next) return;
    aim.current = next;
    stop();
    // Between a tile and its own dot the lines stay as they are.
    const resting = () => now.current.tile === tile && now.current.resting;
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
      setTimeout(
        () => show({ tile, area, resting: !!tile && resting(), dot: false }),
        wait,
      ),
    );
    if (tile) {
      timers.current.push(
        setTimeout(
          () => show({ tile, area, resting: true, dot }),
          dot ? WAIT.dot : REST,
        ),
      );
    }
  };
  return { ...at, enter };
}
