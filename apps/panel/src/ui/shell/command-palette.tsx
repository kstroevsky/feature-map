import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "preact/hooks";
import type { KeyboardEvent } from "../shared/preact-runtime";

export interface CommandPaletteItem {
  id: string;
  group: string;
  label: string;
  rawLabel?: boolean;
  detail?: string;
  rawDetail?: boolean;
  keywords?: string;
  shortcut?: string;
  onSelect: () => void;
}

export interface CommandPaletteProps {
  open: boolean;
  items: readonly CommandPaletteItem[];
  onSelectItem: (item: CommandPaletteItem) => void;
  onClose: () => void;
  t: (text: string) => string;
}

const MAX_RESULTS = 50;

/**
 * Filter palette items by multi-token substring match across translated and source labels.
 * The closest name comes first; items of one group stay together, as the list shows them.
 */
export function filterCommandPaletteItems(
  items: readonly CommandPaletteItem[],
  query: string,
  t: (text: string) => string,
): CommandPaletteItem[] {
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!terms.length) return items.slice(0, MAX_RESULTS);
  const phrase = terms.join(" ");
  const ranked: Array<{ item: CommandPaletteItem; rank: number }> = [];
  for (const item of items) {
    const names = (
      item.rawLabel ? item.label : `${t(item.label)}\n${item.label}`
    ).toLowerCase();
    const detailText = item.detail
      ? item.rawDetail
        ? item.detail
        : `${t(item.detail)} ${item.detail}`
      : "";
    const haystack =
      `${names} ${detailText} ${t(item.group)} ${item.group} ${item.keywords || ""}`.toLowerCase();
    if (terms.every((term) => haystack.includes(term))) {
      const lines = `\n${names}\n`;
      ranked.push({
        item,
        rank: lines.includes(`\n${phrase}\n`)
          ? 0
          : lines.includes("\n" + phrase)
            ? 1
            : lines.includes(" " + phrase)
              ? 2
              : terms.every((term) => names.includes(term))
                ? 3
                : 4,
      });
    }
  }
  const best = ranked
    .sort((a, b) => a.rank - b.rank)
    .slice(0, MAX_RESULTS)
    .map(({ item }) => item);
  return [...new Set(best.map((item) => item.group))].flatMap((group) =>
    best.filter((item) => item.group === group),
  );
}

export function CommandPalette({
  open,
  items,
  onSelectItem,
  onClose,
  t,
}: CommandPaletteProps) {
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const visibleItems = useMemo(
    () => filterCommandPaletteItems(items, query, t),
    [items, query, t],
  );
  const clampedIndex = visibleItems.length
    ? Math.min(activeIndex, visibleItems.length - 1)
    : -1;
  const activeItem = clampedIndex >= 0 ? visibleItems[clampedIndex] : undefined;
  const activeOptionId = activeItem ? `cmd-opt-${clampedIndex}` : undefined;

  useLayoutEffect(() => {
    if (open) {
      setQuery("");
      setActiveIndex(0);
      inputRef.current?.focus({ preventScroll: true });
    }
  }, [open]);

  useEffect(() => {
    if (open && activeOptionId) {
      document
        .getElementById(activeOptionId)
        ?.scrollIntoView?.({ block: "nearest" });
    }
  }, [open, activeOptionId]);

  if (!open) return null;

  const grouped: Array<{
    group: string;
    entries: Array<{ item: CommandPaletteItem; index: number }>;
  }> = [];
  const groupMap = new Map<
    string,
    Array<{ item: CommandPaletteItem; index: number }>
  >();
  visibleItems.forEach((item, index) => {
    let entries = groupMap.get(item.group);
    if (!entries) {
      entries = [];
      groupMap.set(item.group, entries);
      grouped.push({ group: item.group, entries });
    }
    entries.push({ item, index });
  });

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    const k = event.key;
    if (k === "Tab") {
      event.preventDefault();
    } else if (k === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      onClose();
    } else if (k === "ArrowDown" || k === "ArrowUp") {
      event.preventDefault();
      if (visibleItems.length) {
        const step = k === "ArrowDown" ? 1 : -1;
        setActiveIndex(
          (prev) => (prev + step + visibleItems.length) % visibleItems.length,
        );
      }
    } else if (k === "Enter" && !event.isComposing && activeItem) {
      event.preventDefault();
      onSelectItem(activeItem);
    }
  };

  return (
    <div
      className="cmd-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        className="card cmd-box"
        role="dialog"
        aria-modal="true"
        aria-label={t("Command palette")}
        data-react-command-palette=""
      >
        <input
          ref={inputRef}
          type="search"
          className="cmd-in"
          role="combobox"
          list={undefined}
          aria-autocomplete="list"
          aria-expanded="true"
          aria-controls="cmdList"
          aria-activedescendant={activeOptionId}
          aria-label={t("Filter commands")}
          placeholder={t("Jump to a view, feature, flow, decision, or action…")}
          data-fkey="cmd-input"
          value={query}
          onInput={(event) => {
            setQuery(event.currentTarget.value);
            setActiveIndex(0);
          }}
          onKeyDown={handleKeyDown}
        />
        <div
          id="cmdList"
          className="cmd-list"
          role="listbox"
          aria-label={t("Command palette")}
        >
          {grouped.length ? (
            grouped.map(({ group, entries }) => (
              <div key={group} role="group" aria-label={t(group)}>
                <div className="cmd-grp">{t(group)}</div>
                {entries.map(({ item, index }) => {
                  const selected = index === clampedIndex;
                  return (
                    <button
                      key={item.id}
                      id={`cmd-opt-${index}`}
                      type="button"
                      role="option"
                      tabIndex={-1}
                      aria-selected={selected}
                      className="cmd-item"
                      data-cmd-id={item.id}
                      onMouseEnter={() => setActiveIndex(index)}
                      onClick={() => onSelectItem(item)}
                    >
                      <span>
                        {item.rawLabel ? item.label : t(item.label)}
                        {item.detail ? (
                          <small>
                            {item.rawDetail ? item.detail : t(item.detail)}
                          </small>
                        ) : null}
                      </span>
                      {item.shortcut ? <kbd>{item.shortcut}</kbd> : null}
                    </button>
                  );
                })}
              </div>
            ))
          ) : (
            <p className="cmd-empty">{t("No matching commands")}</p>
          )}
        </div>
        <div className="cmd-foot">
          <span>
            <kbd>↑</kbd> <kbd>↓</kbd> {t("to navigate")} · <kbd>↵</kbd>{" "}
            {t("to open")}
          </span>
          <span>
            <kbd>Esc</kbd> {t("to close")}
          </span>
        </div>
      </div>
    </div>
  );
}
