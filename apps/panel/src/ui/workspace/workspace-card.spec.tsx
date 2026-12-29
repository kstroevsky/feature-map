import { renderToStaticMarkup } from "../../test/render-markup";
import { describe, expect, it } from "vitest";
import { WorkspaceCard, type WorkspaceCardProps } from "./workspace-card";
import type { CardLink } from "./workspace-card-parts";

const none = () => {};
const look = {
  status: "ready",
  calls: 0,
  size: 0,
  quality: false,
  isNew: false,
  outdated: false,
} as const;
const link = (n: number, own = false): CardLink => ({
  id: "peer-" + n,
  name: "Peer " + n,
  area: "",
  look,
  why: "Share a link, step " + n,
  own,
});
const card = (more: Partial<WorkspaceCardProps> = {}) =>
  renderToStaticMarkup(
    <WorkspaceCard
      id="export"
      name="Export"
      code="A-1"
      kind="Feature"
      area="Share"
      look={look}
      desc="Save a file."
      stKey="approved"
      stFace="Ready"
      setBy={false}
      autoSt="Ready"
      stOpts={[
        { k: "approved", t: "Approved" },
        { k: "refine", t: "Needs refinement" },
      ]}
      prio=""
      prios={[
        { k: "", t: "No priority" },
        { k: "must", t: "Must" },
      ]}
      phase="mvp"
      phaseFace="MVP"
      phases={[{ k: "mvp", t: "MVP" }]}
      list={null}
      canLeaveList={false}
      queuePos={0}
      status={{ kind: "status", className: "ok", text: "Ready" }}
      design={{ kind: "unbound", text: "Not designed" }}
      bound={false}
      outdatedApproval={false}
      waitingOn={null}
      asks={[]}
      links={[]}
      places={[]}
      note=""
      noteOpen={false}
      canWrite={true}
      canApprove={true}
      allDesc={false}
      allLinks={false}
      onAllDesc={none}
      onAllLinks={none}
      onClose={none}
      onArea={none}
      onSt={none}
      onPrio={none}
      onPhase={none}
      onNudge={none}
      onTop={none}
      onLeaveList={none}
      onPickPeer={none}
      onUnlink={none}
      onNoteOpen={none}
      onNoteSave={() => true}
      onDesign={none}
      onDetails={none}
      onApprove={none}
      onMenu={none}
      t={(text) => text}
      {...more}
    />,
  );
const button = (html: string, fkey: string) =>
  html.match(new RegExp(`<button[^>]*data-fkey="${fkey}".*?</button>`))?.[0];

describe("the card of a feature", () => {
  it("offers to approve, and to approve again when the design has changed", () => {
    expect(button(card(), "wpk-approve")).toContain(">Approve<kbd>a</kbd>");
    const done = button(card({ canApprove: false }), "wpk-approve")!;
    expect(done).toContain(" disabled");
    expect(done).toContain(">Approved</button>");
    const old = card({ outdatedApproval: true });
    expect(button(old, "wpk-approve")).toContain(">Re-approve");
    expect(old).toContain("The design changed since you approved this.");
  });

  it("only shows when nothing can be saved: no actions, and the choices are locked", () => {
    const html = card({ canWrite: false, links: [link(1, true)] });
    expect(button(html, "wpk-approve")).toBeUndefined();
    expect(html.match(/<select[^>]* disabled/g)).toHaveLength(3);
    expect(html).not.toContain("Remove this link");
    expect(button(html, "wpk:Details")).toBeTruthy();
  });

  it("says who set the status", () => {
    const status = (html: string) =>
      html.match(/<label class="fi" title="([^"]*)"/)![1];
    expect(status(card())).toBe("From the map");
    expect(status(card({ setBy: true }))).toBe("Set by you");
  });

  it("gives a reason for each link, three at first, and removes only the person's own", () => {
    const links = [link(1), link(2, true), link(3), link(4), link(5)];
    const html = card({ links });
    expect(html).toContain("Linked features: 5");
    expect(html.match(/data-fkey="wcl:/g)).toHaveLength(3);
    expect(html).toContain("Share a link, step 1");
    expect(html).toContain("All 5 with reasons");
    expect(html.match(/aria-label="Remove this link: [^"]*"/g)).toEqual([
      'aria-label="Remove this link: Peer 2"',
    ]);
    expect(
      card({ links, allLinks: true }).match(/data-fkey="wcl:/g),
    ).toHaveLength(5);
  });

  it("names two calls it waits for and counts the rest", () => {
    const asks = [1, 2, 3, 4].map((n) => ({
      id: "q" + n,
      kind: n === 2 ? "s" : "q",
      title: "Call " + n,
      waits: n,
      onOpen: none,
    }));
    const html = card({ asks });
    expect(html).toContain("<b>Decide:</b> Call 1<small>1 feature waits");
    expect(html).toContain("<b>Idea:</b> Call 2<small>2 features wait");
    expect(html).not.toContain("Call 3");
    expect(html).toContain("And 2 more");
  });

  it("shows the place in the open list and stops at both ends", () => {
    const at = (pos: number) =>
      card({
        list: { title: "Next release", pos, total: 3 },
        canLeaveList: true,
      });
    const off = (html: string, label: string) =>
      / disabled/.test(
        html.match(new RegExp(`<button[^>]*aria-label="${label}[^>]*>`))![0],
      );
    expect(at(1)).toContain("#1 of 3");
    expect([off(at(1), "Up"), off(at(1), "Down")]).toEqual([true, false]);
    expect([off(at(3), "Up"), off(at(3), "Down")]).toEqual([false, true]);
    expect(at(1)).toContain("Remove from the list");
    const outside = at(0);
    expect(outside).toContain("Not in it");
    expect(outside).not.toContain('aria-label="Up');
  });

  it("cuts a long description until asked for all of it", () => {
    const desc = "Long words. ".repeat(20);
    expect(card()).not.toContain("Show all");
    expect(card({ desc })).toContain('class="wc-d cut"');
    expect(card({ desc, allDesc: true })).toContain("Show less");
    expect(card({ desc, allDesc: true })).not.toContain("wc-d cut");
  });
});
