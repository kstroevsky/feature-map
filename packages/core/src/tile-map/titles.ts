/** Widths of the words of a title, in pixels, and of the space between two of them. */
export interface TitleWords {
  words: readonly number[];
  space: number;
}

/** How many lines a title takes: words go on in order, and one wider than the line breaks inside. */
export function titleLines(
  { words, space }: TitleWords,
  width: number,
): number {
  let lines = 1;
  let at = 0;
  for (const word of words) {
    if (at && at + space + word > width) {
      lines++;
      at = 0;
    }
    at += (at ? space : 0) + word;
    if (at > width) {
      const more = Math.ceil(at / width) - 1;
      lines += more;
      at -= more * width;
    }
  }
  return lines;
}

/** The narrowest width that holds a title in so many lines without breaking a word. */
export function titleWidth(title: TitleWords, lines: number): number {
  const { words, space } = title;
  const widths = words.flatMap((_, from) => {
    let sum = -space;
    return words.slice(from).map((word) => (sum += space + word));
  });
  const widest = Math.max(0, ...words);
  return (
    widths
      .filter((width) => width >= widest)
      .sort((a, b) => a - b)
      .find((width) => titleLines(title, width) <= lines) ?? widest
  );
}
