import { useLayoutEffect, useRef, useState } from "preact/hooks";

export interface FeatureChipItem {
  id: string;
  name: string;
  /** The steps of its walkthrough on the design. */
  steps?: number;
}

/** Shared list of clickable feature chips; the caller says where a press leads. */
export function FeatureChipList({
  features,
  onOpenFeature,
  t,
}: {
  features: readonly FeatureChipItem[];
  onOpenFeature: (featureId: string) => void;
  /** Needed only for chips that show their steps. */
  t?: (text: string) => string;
}) {
  return (
    <div className="fchips">
      {features.map((feature, index) => (
        <button
          key={`${feature.id}:${index}`}
          type="button"
          className="fchip"
          data-fkey={`fc:${feature.id}`}
          onClick={() => onOpenFeature(feature.id)}
        >
          {feature.name}
          {t && feature.steps ? (
            <i
              aria-label={t(`${feature.steps} steps`)}
            >{`▶ ${feature.steps}`}</i>
          ) : null}
        </button>
      ))}
    </div>
  );
}

export interface DisclosureNoteSlotProps {
  noteKey: string;
  value: string;
  open: boolean;
  canWrite: boolean;
  placeholder: string;
  label: string;
  cta: string;
  onOpen: () => void;
  onSave: (value: string) => boolean | void;
}

/**
 * Shared disclosure note control: shows a compact CTA link until opened or
 * populated, then renders a debounced textarea that flushes on blur/unmount.
 */
export function DisclosureNoteSlot({
  noteKey,
  value,
  open,
  canWrite,
  placeholder,
  label,
  cta,
  onOpen,
  onSave,
}: DisclosureNoteSlotProps) {
  const [clickedOpen, setClickedOpen] = useState(false);
  const [focused, setFocused] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [draft, setDraft] = useState(value);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const state = useRef({
    key: noteKey,
    value,
    draft: value,
    dirty: false,
    canWrite,
    nextCanWrite: canWrite,
    save: onSave,
    nextSave: onSave,
    pendingSave: onSave,
    timer: null as ReturnType<typeof setTimeout> | null,
  }).current;

  state.value = value;
  state.nextCanWrite = canWrite;
  state.nextSave = onSave;
  if (state.key === noteKey) {
    state.canWrite = canWrite;
    state.save = onSave;
  }

  const clearTimer = () => {
    if (state.timer) {
      clearTimeout(state.timer);
      state.timer = null;
    }
  };

  useLayoutEffect(() => {
    if (!canWrite) {
      setFocused(false);
      clearTimer();
    }
  }, [canWrite]);

  useLayoutEffect(() => {
    if (state.dirty) return;
    state.draft = value;
    setDraft(value);
  }, [value]);

  const flush = () => {
    if (!state.dirty) return;
    clearTimer();
    if (!state.canWrite || state.pendingSave(state.draft.trim()) === false)
      return;
    state.dirty = false;
    setDirty(false);
  };

  useLayoutEffect(() => {
    if (state.key !== noteKey) {
      state.key = noteKey;
      state.canWrite = state.nextCanWrite;
      state.save = state.nextSave;
      state.draft = state.value;
      state.dirty = false;
      setDraft(state.value);
      setDirty(false);
      setClickedOpen(false);
      setFocused(false);
    }
    return () => {
      clearTimer();
      if (state.dirty && state.canWrite) {
        state.dirty = false;
        state.pendingSave(state.draft.trim());
      }
    };
  }, [noteKey]);

  const updateDraft = (nextValue: string) => {
    if (nextValue === state.draft && state.dirty) return;
    state.draft = nextValue;
    setDraft(nextValue);
    state.dirty = true;
    setDirty(true);
    state.pendingSave = state.save;
    clearTimer();
    state.timer = setTimeout(flush, 900);
  };

  if (clickedOpen || open || dirty || focused || !!value) {
    return (
      <textarea
        ref={textareaRef}
        value={draft}
        placeholder={placeholder}
        aria-label={label}
        data-fkey={`ta:${noteKey}`}
        disabled={!canWrite}
        onFocusIn={() => setFocused(true)}
        onInput={(event) => updateDraft(event.currentTarget.value)}
        onFocusOut={() => {
          setFocused(false);
          flush();
        }}
      />
    );
  }

  if (!canWrite) return null;

  return (
    <button
      type="button"
      className="linkbtn addnote"
      data-fkey={`an:${noteKey}`}
      onClick={() => {
        setClickedOpen(true);
        onOpen();
        window.requestAnimationFrame(() => textareaRef.current?.focus());
      }}
    >
      {cta}
    </button>
  );
}
