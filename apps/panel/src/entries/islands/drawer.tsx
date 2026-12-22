import { flushSync } from "../../ui/shared/preact-runtime";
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
import { createSyncMount, mountIsland, unmountIsland } from "./host";

export const mountFeaturePlanControls =
  createSyncMount<FeaturePlanControlsProps>(FeaturePlanControls);
export const mountFeatureNoteEditor =
  createSyncMount<FeatureNoteEditorProps>(FeatureNoteEditor);
export const mountFeatureRelationships =
  createSyncMount<FeatureRelationshipsProps>(FeatureRelationships);
export const mountFeatureVariants =
  createSyncMount<FeatureVariantsProps>(FeatureVariants);
export const mountFeatureDetails =
  createSyncMount<FeatureDrawerDetailsProps>(FeatureDrawerDetails);
export const mountFeatureDrawerHeader =
  createSyncMount<FeatureDrawerHeaderProps>(FeatureDrawerHeader);
export const mountFeatureWorkspace =
  createSyncMount<FeatureWorkspaceProps>(FeatureWorkspace);
export const mountAddFeatureDrawer =
  createSyncMount<AddFeatureDrawerProps>(AddFeatureDrawer);
export const mountDrawerTabs = createSyncMount<DrawerTabsProps>(DrawerTabs);
export const mountDrawerOverviewBanners =
  createSyncMount<DrawerOverviewBannersProps>(DrawerOverviewBanners);
export const mountDrawerReadinessChecklist =
  createSyncMount<DrawerReadinessChecklistProps>(DrawerReadinessChecklist);
export const mountDrawerProjectEvidence =
  createSyncMount<DrawerProjectEvidenceProps>(DrawerProjectEvidence);
export const mountDrawerAppEvidence =
  createSyncMount<DrawerAppEvidenceProps>(DrawerAppEvidence);
export const mountDrawerDesignSection =
  createSyncMount<DrawerDesignSectionProps>(DrawerDesignSection);
export const mountDrawerReferenceSections =
  createSyncMount<DrawerReferenceSectionsProps>(DrawerReferenceSections);
export const mountDrawerFooterNav =
  createSyncMount<DrawerFooterNavProps>(DrawerFooterNav);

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
