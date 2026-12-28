import { WorkspaceArea, type WorkspaceAreaProps } from "./workspace-area";
import { WorkspaceMap, type WorkspaceMapProps } from "./workspace-map";

export type WorkspaceStageProps = WorkspaceMapProps | WorkspaceAreaProps;

/** The whole map, or one area of it as a list. */
export function WorkspaceStage(props: WorkspaceStageProps) {
  return props.view === "map" ? (
    <WorkspaceMap {...props} />
  ) : (
    <WorkspaceArea {...props} />
  );
}
