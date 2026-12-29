import { renderToStaticMarkup } from "../../test/render-markup";
import { describe, expect, it } from "vitest";
import {
  FlowDetailBottom,
  FlowDetailTop,
  FlowLegend,
  FlowList,
  type FlowDetailView,
  type FlowListItemView,
} from "./flows-overview";

const steps: FlowListItemView["steps"] = [
  { title: "Open welcome", state: "play" },
  { title: "Add details", state: "drawn" },
  { title: "Finish", state: "none" },
];

const flow: FlowDetailView = {
  id: "first-visit",
  title: "Create an account",
  persona: "New customer",
  goal: "Complete account setup",
  phaseClass: "ph p1",
  phaseLabel: "Possible from Ready",
  becauseLabel: "because of Welcome",
  unphasedMessage: "Also needs 1 feature with no phase yet: Profile.",
  reviewStatus: "changes",
  reviewLabel: "Needs changes",
  canWrite: true,
  note: "Clarify the final step.",
  noteOpen: false,
  reviewByline: "Changed by Alex · 14 Dec",
  readOnlyMessage: "",
  playable: true,
  playCount: 1,
  stepCount: 3,
  partCount: 2,
  steps: [
    {
      n: 1,
      state: "play",
      title: "Open welcome",
      does: "Choose to create an account",
      screenLabel: "HOME · Welcome",
      boardTitle: "Home board",
      boardUrl: "https://example.test/home",
      stateLabel: "Plays on the design · 1 part",
      gap: "",
      features: [
        {
          id: "welcome",
          name: "Welcome feature",
          status: "drawn",
          statusTitle: "Drawn · Ready",
          phaseLabel: "P1",
        },
      ],
    },
    {
      n: 2,
      state: "drawn",
      title: "Add details",
      does: "Enter the profile details",
      screenLabel: "PROFILE · Profile",
      boardTitle: "Profile board",
      boardUrl: "",
      stateLabel: "Drawn on Profile board, not bound yet",
      gap: "",
      features: [],
    },
    {
      n: 3,
      state: "none",
      title: "Finish",
      does: "Confirm the new account",
      screenLabel: "CONFIRM · Confirmation",
      boardTitle: "",
      boardUrl: "",
      stateLabel: "Not drawn",
      gap: "The confirmation screen is missing.",
      features: [],
    },
  ],
  relatedItems: [
    {
      id: "decision-1",
      title: "Should the profile be optional?",
      kindLabel: "Open question",
      done: false,
      onActivate: () => {},
    },
  ],
};

const listItems: FlowListItemView[] = [
  {
    id: flow.id,
    title: flow.title,
    persona: flow.persona,
    phaseClass: flow.phaseClass,
    phaseShort: "P1",
    playCount: flow.playCount,
    stepCount: flow.stepCount,
    reviewStatus: flow.reviewStatus,
    reviewLabel: flow.reviewLabel,
    hasNote: true,
    steps,
  },
];

const t = (text: string) => text;
const noop = () => {};

describe("User Flows React presentation", () => {
  it("renders the legend, selectable flow list, review state and step coverage", () => {
    const markup = renderToStaticMarkup(
      <>
        <div className="legend">
          <FlowLegend counts={{ play: 1, drawn: 1, none: 1 }} t={t} />
        </div>
        <nav className="flist">
          <FlowList
            flows={listItems}
            selectedId={flow.id}
            onSelectFlow={noop}
            t={t}
          />
        </nav>
      </>,
    );

    expect(markup).toContain("Plays on the design · 1");
    expect(markup).toContain("Drawn, not bound yet · 1");
    expect(markup).toContain("Not drawn · 1");
    expect(markup).toContain('aria-current="true"');
    expect(markup).toContain('data-fkey="fl:first-visit"');
    expect(markup).toContain("1 of 3 steps play");
    expect(markup).toContain('class="sts"');
    expect(markup).toContain('class="cbar"');
    expect(markup).toContain('title="Has a note"');
  });

  it("renders the detail actions, phase explanation, step coverage and related decisions", () => {
    const markup = renderToStaticMarkup(
      <div className="fdetail">
        <FlowDetailTop
          flow={flow}
          onPlayFlow={noop}
          onCopyMarkdown={noop}
          onCopyLink={noop}
          onSetReviewStatus={noop}
          onSetReviewNote={noop}
          onOpenNote={noop}
          onSelectStep={noop}
          onOpenFeature={noop}
          onShowList={noop}
          t={t}
        />
        <FlowDetailBottom
          flow={flow}
          onPlayFlow={noop}
          onCopyMarkdown={noop}
          onCopyLink={noop}
          onSetReviewStatus={noop}
          onSetReviewNote={noop}
          onOpenNote={noop}
          onSelectStep={noop}
          onOpenFeature={noop}
          onShowList={noop}
          t={t}
        />
      </div>,
    );

    expect(markup).toContain("User flow · New customer");
    expect(markup).toContain("Complete account setup");
    expect(markup).toContain("because of Welcome");
    expect(markup).toContain("Also needs 1 feature with no phase yet");
    expect(markup).toContain("Play the flow on the design");
    expect(markup).toContain("Copy as Markdown");
    expect(markup).toContain("Your review");
    expect(markup).toContain('aria-pressed="true"');
    expect(markup).toContain("Changed by Alex · 14 Dec");
    expect(markup).toContain('aria-label="Your note on Create an account"');
    expect(markup).toContain("Clarify the final step.");
    expect(markup).toContain('id="fs-first-visit-1"');
    expect(markup).toContain('id="fs-first-visit-3"');
    expect(markup).toContain("Drawn on Profile board, not bound yet");
    expect(markup).toContain("The confirmation screen is missing.");
    expect(markup).toContain("Open in Claude");
    expect(markup).toContain("Welcome feature");
    expect(markup).toContain("Decisions that shape this flow");
    expect(markup).toContain("Should the profile be optional?");
    expect(markup).toContain("Open question");
    expect(markup).toContain('rel="noopener"');
  });

  it("keeps unavailable flows disabled and escapes project-provided text", () => {
    const unsafe: FlowDetailView = {
      ...flow,
      title: '<img src=x onerror="alert(1)">',
      playable: false,
      steps: [
        {
          ...flow.steps[0]!,
          title: '<img src=x onerror="alert(2)">',
          features: [
            {
              ...flow.steps[0]!.features[0]!,
              name: '<img src=x onerror="alert(3)">',
            },
          ],
        },
      ],
      relatedItems: [],
    };
    const markup = renderToStaticMarkup(
      <>
        <FlowDetailTop
          flow={unsafe}
          onPlayFlow={noop}
          onCopyMarkdown={noop}
          onCopyLink={noop}
          onSetReviewStatus={noop}
          onSetReviewNote={noop}
          onOpenNote={noop}
          onSelectStep={noop}
          onOpenFeature={noop}
          onShowList={noop}
          t={t}
        />
        <FlowDetailBottom
          flow={unsafe}
          onPlayFlow={noop}
          onCopyMarkdown={noop}
          onCopyLink={noop}
          onSetReviewStatus={noop}
          onSetReviewNote={noop}
          onOpenNote={noop}
          onSelectStep={noop}
          onOpenFeature={noop}
          onShowList={noop}
          t={t}
        />
      </>,
    );

    expect(markup).toContain('disabled=""');
    expect(markup).toContain("&lt;img");
    expect(markup).not.toContain("<img");
  });

  it("translates the heading and who reviewed the flow", () => {
    const actions = {
      onPlayFlow: noop,
      onCopyMarkdown: noop,
      onCopyLink: noop,
      onSetReviewStatus: noop,
      onSetReviewNote: noop,
      onOpenNote: noop,
      onSelectStep: noop,
      onOpenFeature: noop,
      onShowList: () => {},
    };
    const markup = renderToStaticMarkup(
      <FlowDetailTop
        flow={flow}
        {...actions}
        t={(text) => `translated:${text}`}
      />,
    );
    expect(markup).toContain("translated:User flow · New customer");
    expect(markup).toContain("translated:Changed by Alex · 14 Dec");
  });

  it("preserves read-only review messaging and hides the note action", () => {
    const readOnly: FlowDetailView = {
      ...flow,
      canWrite: false,
      note: "",
      noteOpen: false,
      readOnlyMessage: "Recording decisions needs edit access to this page.",
    };
    const markup = renderToStaticMarkup(
      <FlowDetailTop
        flow={readOnly}
        onPlayFlow={noop}
        onCopyMarkdown={noop}
        onCopyLink={noop}
        onSetReviewStatus={noop}
        onSetReviewNote={noop}
        onOpenNote={noop}
        onSelectStep={noop}
        onOpenFeature={noop}
        onShowList={noop}
        t={t}
      />,
    );

    expect(markup).toContain('disabled=""');
    expect(markup).toContain(
      "Recording decisions needs edit access to this page.",
    );
    expect(markup).not.toContain("Add a note on this flow");
  });
});
