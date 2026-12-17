const SVG_NAMESPACE = "http://www.w3.org/2000/svg";

export interface WorkspaceGraphLayers {
  underlay: SVGSVGElement;
  canvas: HTMLElement;
  overlay: HTMLElement;
  minimapHost: HTMLElement;
  minimap: HTMLElement;
}

/** Create the DOM layers shared by the Workspace renderer and its host UI. */
export function createWorkspaceGraphLayers(
  stage: HTMLElement,
): WorkspaceGraphLayers {
  const document = stage.ownerDocument;
  const underlay = document.createElementNS(SVG_NAMESPACE, "svg");
  underlay.setAttribute("class", "ws-terr");
  underlay.setAttribute("id", "wsTerr");
  underlay.setAttribute("aria-hidden", "true");

  const canvas = document.createElement("div");
  canvas.className = "ws-canvas";
  canvas.id = "wsCanvas";

  const overlay = document.createElement("div");
  overlay.className = "ws-overlay";

  const lasso = document.createElementNS(SVG_NAMESPACE, "svg");
  lasso.setAttribute("class", "ws-lasso");
  lasso.setAttribute("aria-hidden", "true");
  overlay.appendChild(lasso);

  const minimapHost = document.createElement("div");
  minimapHost.className = "ws-mini";
  minimapHost.setAttribute("aria-hidden", "true");

  const minimap = document.createElement("div");
  minimap.id = "wsMini";
  minimapHost.appendChild(minimap);

  stage.appendChild(underlay);
  stage.appendChild(canvas);
  stage.appendChild(overlay);
  stage.appendChild(minimapHost);

  return { underlay, canvas, overlay, minimapHost, minimap };
}
