import { flushSync } from "react-dom";
import {
  FeatureNoteEditor,
  type FeatureNoteEditorProps,
} from "../../ui/drawer/feature-note-editor";
import {
  FeaturePlanControls,
  type FeaturePlanControlsProps,
} from "../../ui/drawer/feature-plan-controls";
import {
  FeatureRelationships,
  type FeatureRelationshipsProps,
} from "../../ui/drawer/feature-relationships";
import {
  FeatureVariants,
  type FeatureVariantsProps,
} from "../../ui/drawer/feature-variants";
import {
  FeatureComparison,
  type FeatureComparisonMount,
  type FeatureComparisonProps,
} from "../../ui/drawer/feature-comparison";
import {
  FeatureDrawerDetails,
  type FeatureDrawerDetailsProps,
} from "../../ui/drawer/feature-details";
import {
  FeatureDrawerHeader,
  type FeatureDrawerHeaderProps,
} from "../../ui/drawer/feature-drawer-header";
import {
  FeatureWorkspace,
  type FeatureWorkspaceProps,
} from "../../ui/drawer/feature-workspace";
import {
  DrawerAppEvidence,
  DrawerProjectEvidence,
  DrawerReadinessChecklist,
  type DrawerAppEvidenceProps,
  type DrawerProjectEvidenceProps,
  type DrawerReadinessChecklistProps,
} from "../../ui/drawer/feature-drawer-evidence";
import {
  AddFeatureDrawer,
  DrawerDesignSection,
  DrawerFooterNav,
  DrawerOverviewBanners,
  DrawerReferenceSections,
  DrawerTabs,
  type AddFeatureDrawerProps,
  type DrawerDesignSectionProps,
  type DrawerFooterNavProps,
  type DrawerOverviewBannersProps,
  type DrawerReferenceSectionsProps,
  type DrawerTabsProps,
} from "../../ui/drawer/feature-drawer-sections";
import { mountIsland, unmountIsland } from "./host";

/** The legacy feature drawer keeps command ownership and mounts its plan controls here. */
export function mountFeaturePlanControls(
  host: Element,
  props: FeaturePlanControlsProps,
): () => void {
  flushSync(() => mountIsland(host, <FeaturePlanControls {...props} />));
  return () => unmountIsland(host);
}

/** The legacy host retains feature-note drafts and their save debounce. */
export function mountFeatureNoteEditor(
  host: Element,
  props: FeatureNoteEditorProps,
): () => void {
  flushSync(() => mountIsland(host, <FeatureNoteEditor {...props} />));
  return () => unmountIsland(host);
}

/** The legacy feature drawer keeps relationship actions in its command layer. */
export function mountFeatureRelationships(
  host: Element,
  props: FeatureRelationshipsProps,
): () => void {
  flushSync(() => mountIsland(host, <FeatureRelationships {...props} />));
  return () => unmountIsland(host);
}

/** The legacy feature drawer keeps variant decisions and preview actions in its command layer. */
export function mountFeatureVariants(
  host: Element,
  props: FeatureVariantsProps,
): () => void {
  flushSync(() => mountIsland(host, <FeatureVariants {...props} />));
  return () => unmountIsland(host);
}

/** Mount comparison chrome and return the frame hosts to the legacy viewer. */
export function mountFeatureComparison(
  host: Element,
  props: FeatureComparisonProps,
): FeatureComparisonMount {
  const previousI18nSkip = host.getAttribute("data-i18n-skip");
  const restoreI18nSkip = () => {
    if (previousI18nSkip === null) {
      host.removeAttribute("data-i18n-skip");
    } else {
      host.setAttribute("data-i18n-skip", previousI18nSkip);
    }
  };
  host.setAttribute("data-i18n-skip", "");

  try {
    flushSync(() => mountIsland(host, <FeatureComparison {...props} />));
    const panes = Array.from(
      host.querySelectorAll<HTMLElement>(".fb-pane[data-fb-variant]"),
    ).map((pane) => {
      const fitHost = pane.querySelector<HTMLElement>("[data-fb-pane-host]");
      const errorHost = pane.querySelector<HTMLElement>(
        "[data-fb-pane-errors]",
      );
      if (!fitHost || !errorHost) {
        throw new Error("Comparison pane is missing a viewer host");
      }
      return {
        name: pane.dataset.fbVariant || "",
        fitHost,
        errorHost,
      };
    });

    if (panes.length !== props.panes.length) {
      throw new Error("Comparison island did not render both panes");
    }

    let mounted = true;
    return {
      panes,
      unmount() {
        if (!mounted) return;
        mounted = false;
        unmountIsland(host);
        restoreI18nSkip();
      },
    };
  } catch (error) {
    unmountIsland(host);
    restoreI18nSkip();
    throw error;
  }
}

/** The legacy feature drawer keeps confirmation writes in its command layer. */
export function mountFeatureDetails(
  host: Element,
  props: FeatureDrawerDetailsProps,
): () => void {
  flushSync(() => mountIsland(host, <FeatureDrawerDetails {...props} />));
  return () => unmountIsland(host);
}

/** Render drawer navigation while the legacy panel owns navigation and copy actions. */
export function mountFeatureDrawerHeader(
  host: Element,
  props: FeatureDrawerHeaderProps,
): () => void {
  flushSync(() => mountIsland(host, <FeatureDrawerHeader {...props} />));
  return () => unmountIsland(host);
}

/** Mount the feature Workspace while the legacy panel keeps its command ownership. */
export function mountFeatureWorkspace(
  host: Element,
  props: FeatureWorkspaceProps,
): () => void {
  flushSync(() => mountIsland(host, <FeatureWorkspace {...props} />));
  return () => unmountIsland(host);
}

export function mountAddFeatureDrawer(
  host: Element,
  props: AddFeatureDrawerProps,
): () => void {
  flushSync(() => mountIsland(host, <AddFeatureDrawer {...props} />));
  return () => unmountIsland(host);
}

export function mountDrawerTabs(
  host: Element,
  props: DrawerTabsProps,
): () => void {
  flushSync(() => mountIsland(host, <DrawerTabs {...props} />));
  return () => unmountIsland(host);
}

export function mountDrawerOverviewBanners(
  host: Element,
  props: DrawerOverviewBannersProps,
): () => void {
  flushSync(() => mountIsland(host, <DrawerOverviewBanners {...props} />));
  return () => unmountIsland(host);
}

export function mountDrawerReadinessChecklist(
  host: Element,
  props: DrawerReadinessChecklistProps,
): () => void {
  flushSync(() => mountIsland(host, <DrawerReadinessChecklist {...props} />));
  return () => unmountIsland(host);
}

export function mountDrawerProjectEvidence(
  host: Element,
  props: DrawerProjectEvidenceProps,
): () => void {
  flushSync(() => mountIsland(host, <DrawerProjectEvidence {...props} />));
  return () => unmountIsland(host);
}

export function mountDrawerAppEvidence(
  host: Element,
  props: DrawerAppEvidenceProps,
): () => void {
  flushSync(() => mountIsland(host, <DrawerAppEvidence {...props} />));
  return () => unmountIsland(host);
}

export function mountDrawerDesignSection(
  host: Element,
  props: DrawerDesignSectionProps,
): () => void {
  flushSync(() => mountIsland(host, <DrawerDesignSection {...props} />));
  return () => unmountIsland(host);
}

export function mountDrawerReferenceSections(
  host: Element,
  props: DrawerReferenceSectionsProps,
): () => void {
  flushSync(() => mountIsland(host, <DrawerReferenceSections {...props} />));
  return () => unmountIsland(host);
}

export function mountDrawerFooterNav(
  host: Element,
  props: DrawerFooterNavProps,
): () => void {
  flushSync(() => mountIsland(host, <DrawerFooterNav {...props} />));
  return () => unmountIsland(host);
}
