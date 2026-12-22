export interface FeatureNoteEditorProps {
  value: string;
  placeholder: string;
  label: string;
  dataFkey: string;
  canWrite: boolean;
  onChange: (value: string) => void;
  onBlur: () => void;
}

/** The feature note textarea receives draft state and save behavior from the legacy host. */
export function FeatureNoteEditor({
  value,
  placeholder,
  label,
  dataFkey,
  canWrite,
  onChange,
  onBlur,
}: FeatureNoteEditorProps) {
  return (
    <textarea
      aria-label={label}
      data-fkey={dataFkey}
      disabled={!canWrite}
      onFocusOut={onBlur}
      onInput={(event) => onChange(event.currentTarget.value)}
      placeholder={placeholder}
      value={value}
    />
  );
}
