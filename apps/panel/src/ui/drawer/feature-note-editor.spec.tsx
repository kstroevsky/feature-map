import { renderToStaticMarkup } from "../../test/render-markup";
import { describe, expect, it, vi } from "vitest";
import {
  FeatureNoteEditor,
  type FeatureNoteEditorProps,
} from "./feature-note-editor";

const baseProps: FeatureNoteEditorProps = {
  value: "Existing note",
  placeholder: "Scope and open questions",
  label: "Your note on Export report",
  dataFkey: "ta:feat:report-export",
  canWrite: true,
  onChange: vi.fn(),
  onBlur: vi.fn(),
};

describe("FeatureNoteEditor", () => {
  it("renders the controlled note field and preserves its accessibility hooks", () => {
    const markup = renderToStaticMarkup(<FeatureNoteEditor {...baseProps} />);

    expect(markup).toContain('aria-label="Your note on Export report"');
    expect(markup).toContain('placeholder="Scope and open questions"');
    expect(markup).toContain('data-fkey="ta:feat:report-export"');
    expect(markup).toContain(">Existing note</textarea>");
  });

  it("keeps the note visible and disabled when the host is read-only", () => {
    const markup = renderToStaticMarkup(
      <FeatureNoteEditor {...baseProps} canWrite={false} />,
    );

    expect(markup).toContain('data-fkey="ta:feat:report-export"');
    expect(markup).toContain("disabled=");
    expect(markup).toContain(">Existing note</textarea>");
  });
});
