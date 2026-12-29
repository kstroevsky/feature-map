import { isValidElement, type ComponentChildren, type VNode } from "preact";
import { renderToStaticMarkup } from "../../test/render-markup";
import { describe, expect, it, vi } from "vitest";
import {
  BoardsCoverageBody,
  BoardsDriftList,
  BoardsMirror,
  type DriftHealItem,
} from "./boards-sync";

const id = (text: string) => text;

function collectButtons(
  node: ComponentChildren,
  out: VNode<{ onClick?: () => void; disabled?: boolean }>[] = [],
) {
  if (!node) return out;
  if (Array.isArray(node)) {
    for (const child of node) collectButtons(child, out);
    return out;
  }
  if (isValidElement(node)) {
    const props = node.props as {
      children?: ComponentChildren;
      onClick?: () => void;
      disabled?: boolean;
    };
    if (node.type === "button") {
      out.push(node as VNode<{ onClick?: () => void; disabled?: boolean }>);
    }
    collectButtons(props.children, out);
  }
  return out;
}

describe("Boards sync, drift, and coverage views", () => {
  it("renders unsynced notice and synced mirror canvas cards including empty metadata branches", () => {
    const unsynced = renderToStaticMarkup(
      <BoardsMirror synced={false} canvases={[]} t={id} />,
    );
    expect(unsynced).toContain("Not synced yet");

    const synced = renderToStaticMarkup(
      <BoardsMirror
        synced={true}
        canvases={[
          {
            id: "main",
            title: "Main Canvas",
            url: "https://claude.ai/artifact/main",
            fileCount: 3,
            version: "v4",
            changedFiles: ["Home.html"],
          },
          {
            id: "secondary",
            title: "Local Canvas",
            fileCount: 1,
            version: "",
            changedFiles: [],
          },
        ]}
        t={id}
      />,
    );
    expect(synced).toContain("Main Canvas");
    expect(synced).toContain("Open in Claude");
    expect(synced).toContain('rel="noopener"');
    expect(synced).toContain("3 files in step with the design · version v4");
    expect(synced).toContain("Changed in the last sync: Home.html");
    expect(synced).toContain("Local Canvas");
    expect(synced).toContain(
      "1 file in step with the design · version unknown",
    );
    expect(synced).toContain(
      "No design changes since the map was first synced.",
    );
  });

  it("renders drift parity branches including unsynced empty output, early-return heal hiding, singular unbound, open variants, shifted problems, and disabled heals", () => {
    expect(
      renderToStaticMarkup(
        <BoardsDriftList
          synced={false}
          unboundControlCount={5}
          variantsGone={[]}
          problems={[]}
          ruleCount={10}
          syncedWhen="20 Dec"
          heals={[]}
          onOpenFeatureDrawer={() => {}}
          onAcceptHeal={() => {}}
          t={id}
        />,
      ),
    ).toBe("");

    const sampleHeal: DriftHealItem = {
      key: "k1",
      feature: "export",
      proposalHash: "a".repeat(64),
      label: "Export",
      file: "Main.html",
      tag: "button",
      to: "Download",
      scorePercent: 92,
      accepted: false,
      canAccept: true,
    };

    const clean = renderToStaticMarkup(
      <ul>
        <BoardsDriftList
          synced={true}
          unboundControlCount={1}
          variantsGone={[
            {
              featureId: "export",
              featureName: "Export",
              variantTitle: "Compact",
              rejected: true,
            },
            {
              featureId: "share",
              featureName: "Share",
              variantTitle: "Modal",
              rejected: false,
            },
          ]}
          problems={[]}
          ruleCount={12}
          syncedWhen="20 Dec"
          heals={[sampleHeal]}
          onOpenFeatureDrawer={() => {}}
          onAcceptHeal={() => {}}
          t={id}
        />
      </ul>,
    );
    expect(clean).toContain("1 control on the screens below is not bound");
    expect(clean).toContain("is no longer on the design, as decided");
    expect(clean).toContain(
      "is no longer on the design; no way was chosen yet",
    );
    expect(clean).toContain(
      "Every binding was found in the current designs (12 rules)",
    );
    expect(clean).not.toContain("Use this match");
    expect(clean).not.toContain("Fix offered:");

    const broken = renderToStaticMarkup(
      <ul>
        <BoardsDriftList
          synced={true}
          unboundControlCount={2}
          variantsGone={[]}
          problems={[
            {
              id: "export",
              firstFeatureId: "export",
              label: "Export",
              detail: "Button removed",
              kind: "broken",
            },
            {
              id: "orphan",
              firstFeatureId: null,
              label: "orphan",
              detail: "Moved across cards",
              kind: "shifted",
            },
          ]}
          ruleCount={12}
          syncedWhen="20 Dec"
          heals={[
            sampleHeal,
            {
              ...sampleHeal,
              key: "k-ro",
              canAccept: false,
            },
            {
              key: "k2",
              feature: "share",
              proposalHash: "b".repeat(64),
              label: "Share",
              file: "Main.html",
              tag: "button",
              to: "Send",
              scorePercent: 88,
              accepted: true,
              canAccept: false,
            },
          ]}
          onOpenFeatureDrawer={() => {}}
          onAcceptHeal={() => {}}
          t={id}
        />
      </ul>,
    );
    expect(broken).toContain("2 controls on the screens below are not bound");
    expect(broken).toContain("Binding lost");
    expect(broken).toContain('class="sts off"');
    expect(broken).toContain("May point elsewhere");
    expect(broken).toContain("data-boards-drift-island");
    expect(broken).toContain('data-fkey="heal:k1"');
    expect(broken).toContain('disabled="" data-fkey="heal:k-ro"');
    expect(broken).toContain("Use this match");
    expect(broken).toContain("92% alike");
    expect(broken).toContain("Accepted · queued for the next design check");
  });

  it("dispatches interactive drift and coverage button callbacks and ignores null problem targets", () => {
    const opened: string[] = [];
    const accepted: DriftHealItem[] = [];
    const heal: DriftHealItem = {
      key: "k1",
      feature: "export",
      proposalHash: "a".repeat(64),
      label: "Export",
      file: "Main.html",
      tag: "button",
      to: "Download",
      scorePercent: 92,
      accepted: false,
      canAccept: true,
    };

    const driftTree = BoardsDriftList({
      synced: true,
      unboundControlCount: 0,
      variantsGone: [
        {
          featureId: "variant-feat",
          featureName: "Variant Feature",
          variantTitle: "Compact",
          rejected: false,
        },
      ],
      problems: [
        {
          id: "export",
          firstFeatureId: "export",
          label: "Export",
          detail: "Missing",
          kind: "broken",
        },
        {
          id: "unknown",
          firstFeatureId: null,
          label: "unknown",
          detail: "Shifted",
          kind: "shifted",
        },
      ],
      ruleCount: 5,
      syncedWhen: "20 Dec",
      heals: [heal],
      onOpenFeatureDrawer: (featureId) => opened.push(featureId),
      onAcceptHeal: (item) => accepted.push(item),
      t: id,
    });
    const driftButtons = collectButtons(driftTree);
    expect(driftButtons).toHaveLength(4);
    for (const button of driftButtons) button.props.onClick?.();
    expect(opened).toEqual(["variant-feat", "export"]);
    expect(accepted).toEqual([heal]);

    const openDesign = vi.fn();
    const covTree = BoardsCoverageBody({
      rows: [
        {
          key: "main:Home.html",
          boardTitle: "Home",
          canvasTitle: "Main",
          features: [{ id: "export", name: "Export", steps: 2 }],
          elementCount: 3,
          unbound: [],
          changed: null,
        },
      ],
      onOpenDesign: openDesign,
      t: id,
    });
    const covButtons = collectButtons(covTree);
    expect(covButtons).toHaveLength(1);
    covButtons[0]?.props.onClick?.();
    expect(openDesign).toHaveBeenCalledWith("export");
  });

  it("shows where the canvas says a board stands, and nothing for a board without a mark", () => {
    const row = {
      boardTitle: "Home",
      canvasTitle: "Main",
      features: [],
      elementCount: 0,
      unbound: [],
      changed: null,
    };
    const markup = renderToStaticMarkup(
      <table>
        <tbody>
          <BoardsCoverageBody
            onOpenDesign={() => {}}
            t={id}
            rows={[
              {
                ...row,
                key: "a",
                standing: { k: "agreed", t: "Agreed", why: "the legend" },
              },
              { ...row, key: "b", standing: { k: "refused", t: "Refused" } },
              { ...row, key: "c", standing: null },
            ]}
          />
        </tbody>
      </table>,
    );
    expect(markup).toContain(
      '<span class="tt">Home</span><span class="cellrow"><span class="sub mono">Main</span><span class="tier t1" title="the legend">Agreed</span></span>',
    );
    expect(markup).toContain('<span class="tier">Refused</span>');
    expect(markup.match(/class="tier/g)).toHaveLength(2);
  });

  it("renders per-board coverage rows with walkthrough chips, unbound controls, and change lists", () => {
    const translated: string[] = [];
    const markup = renderToStaticMarkup(
      <table>
        <tbody>
          <BoardsCoverageBody
            onOpenDesign={() => {}}
            t={(text) => {
              translated.push(text);
              return text;
            }}
            rows={[
              {
                key: "main:Home.html",
                boardTitle: "Home <script>",
                canvasTitle: "Main",
                features: [{ id: "export", name: "Export", steps: 2 }],
                elementCount: 4,
                unbound: [{ kind: "heading", label: "Welcome" }],
                changed: {
                  added: [{ tag: "button", label: "Save" }],
                  removed: [{ tag: "button", label: "Cancel" }],
                  when: "20 Dec",
                },
              },
              {
                key: "main:Same.html",
                boardTitle: "Same Controls",
                canvasTitle: "Main",
                features: [],
                elementCount: 0,
                unbound: [],
                changed: {
                  added: [],
                  removed: [],
                  when: "",
                },
              },
              {
                key: "main:Empty.html",
                boardTitle: "Empty",
                canvasTitle: "Main",
                features: [],
                elementCount: 0,
                unbound: [],
                changed: null,
              },
            ]}
          />
        </tbody>
      </table>,
    );
    expect(markup).toContain("Home &lt;script&gt;");
    expect(markup).not.toContain("<script>");
    expect(markup).toContain("▶ 2");
    expect(translated).toContain("2 steps");
    expect(translated).toContain("heading “Welcome”");
    expect(translated).toContain("− button “Cancel”");
    expect(markup).toContain("1 control");
    expect(markup).toContain("+1 / −1 · 20 Dec");
    expect(markup).toContain("Changed, same controls");
    expect(markup).toContain("None yet");
  });

  it("translates an offered match as one sentence", () => {
    const seen: string[] = [];
    const t = (text: string) => (seen.push(text), text);
    renderToStaticMarkup(
      <ul>
        <BoardsDriftList
          synced={true}
          unboundControlCount={0}
          variantsGone={[]}
          problems={[
            {
              id: "export",
              firstFeatureId: "export",
              label: "Export",
              detail: "Button removed",
              kind: "broken",
            },
          ]}
          ruleCount={1}
          syncedWhen="20 Dec"
          heals={[
            {
              key: "k1",
              feature: "export",
              proposalHash: "a".repeat(64),
              label: "Export",
              file: "Main.html",
              tag: "button",
              to: "Download",
              scorePercent: 92,
              accepted: false,
              canAccept: true,
            },
          ]}
          onOpenFeatureDrawer={() => {}}
          onAcceptHeal={() => {}}
          t={t}
        />
      </ul>,
    );
    expect(seen).toContain(
      "“Export” is gone from Main.html; the closest element now is button “Download” (92% alike).",
    );
  });
});
