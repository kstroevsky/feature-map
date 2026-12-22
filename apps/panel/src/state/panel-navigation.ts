import { bindLegacyFields } from "./legacy-fields";

const navigationFields =
  "view mode drawer drTab sel q source sort dir group rphase flow flowStep".split(
    " ",
  ) as (keyof PanelNavigationFields)[];

export type PanelDrawerTab = "" | "overview" | "work";

export interface PanelNavigationFields {
  view: string;
  mode: string;
  drawer: string;
  drTab: PanelDrawerTab;
  sel: string;
  q: string;
  source: string;
  sort: string;
  dir: number;
  group: string;
  rphase: string;
  flow: string;
  flowStep: string | 0;
}

/** Keep the legacy state object compatible while the store owns these fields. */
export function bindPanelNavigation<T extends PanelNavigationFields>(
  target: T,
) {
  return bindLegacyFields(target, navigationFields);
}
