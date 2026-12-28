import { WorkspaceArea, type WorkspaceAreaProps } from "./workspace-area";
import { WorkspaceMap, type WorkspaceMapProps } from "./workspace-map";

export type WorkspaceStageProps = WorkspaceMapProps | WorkspaceAreaProps;

/** The whole map, or one area of it as a list. */
export function WorkspaceStage(props: WorkspaceStageProps) {
  if (props.view !== "map") return <WorkspaceArea {...props} />;
  if (!props.boxes.length) {
    return <p className="g-empty">{props.t("No features yet.")}</p>;
  }
  return <WorkspaceMap {...props} />;
}
