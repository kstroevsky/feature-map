import { bindLegacyFields } from "./legacy-fields";

export interface WorkspaceSessionFields {
  peek: string;
  focus: string;
  list: string;
  menu: string;
  confirmDeleteList: string;
  listQuery?: string;
  menuFocus?: boolean;
}

const sessionFields =
  "peek focus list menu confirmDeleteList listQuery menuFocus".split(
    " ",
  ) as (keyof WorkspaceSessionFields)[];

/** Keep the legacy workspace session object compatible while the store owns its UI state. */
export function bindWorkspaceSession<T extends WorkspaceSessionFields>(
  target: T,
) {
  return bindLegacyFields(target, sessionFields);
}
