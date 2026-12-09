import { bindLegacyFields } from "./legacy-fields";

const navigationFields =
  "view mode drawer sel q source sort dir group rphase".split(
    " ",
  ) as (keyof PanelNavigationFields)[];

export interface PanelNavigationFields {
  view: string;
  mode: string;
  drawer: string;
  sel: string;
  q: string;
  source: string;
  sort: string;
  dir: number;
  group: string;
  rphase: string;
}

/** Keep the legacy state object compatible while the store owns these fields. */
export function bindPanelNavigation<T extends PanelNavigationFields>(
  target: T,
) {
  return bindLegacyFields(target, navigationFields);
}
