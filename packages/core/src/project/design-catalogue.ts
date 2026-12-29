export interface ProjectDesignBoard {
  id: string;
  title: string;
  canvas?: string | null;
  files?: readonly string[] | null;
  tier?: string;
  use?: string;
  auto?: boolean;
  screens?: string[];
  [key: string]: unknown;
}

export interface DesignCanvasBoard {
  file: string;
  title: string;
  live?: boolean;
}

export interface DesignCanvas {
  id: string;
  title: string;
  kind: string;
  boards: readonly DesignCanvasBoard[];
}

export interface DesignBinding {
  canvas: string;
  board: string;
  step?: unknown;
}

export interface DesignScreenSource {
  code: string;
  canvas: string;
  board: string;
  label?: string;
}

export interface ProjectScreen {
  board: string;
  label?: string | undefined;
}

export interface DesignCatalogueOptions {
  projectBoards: readonly ProjectDesignBoard[];
  canvases: readonly DesignCanvas[];
  designScreens: readonly DesignScreenSource[];
  projectScreens?: Readonly<Record<string, readonly [string, string]>>;
  slug: (value: string) => string;
}

export interface DesignCatalogue {
  boards: ProjectDesignBoard[];
  boardById: Record<string, ProjectDesignBoard>;
  screens: Record<string, ProjectScreen>;
  /** The ids of the boards that a drawn file of a canvas stands on. */
  boardsOf: (canvasId: string, file: string) => readonly string[];
}

/** Combine project board definitions with boards discovered in the designs. */
export function buildDesignCatalogue(
  options: DesignCatalogueOptions,
): DesignCatalogue {
  const boards = options.projectBoards.slice();
  const canvasesById = new Map<string, DesignCanvas>();
  options.canvases.forEach((canvas) => {
    if (!canvasesById.has(canvas.id)) canvasesById.set(canvas.id, canvas);
  });

  const boardById = Object.create(null) as Record<string, ProjectDesignBoard>;
  boards.forEach((board) => {
    boardById[board.id] = board;
  });

  function catalogueBoardFor(canvasId: string, file: string): string | null {
    const canvas = canvasesById.get(canvasId) || null;

    for (const board of boards) {
      const files = board.files || [];
      if (
        board.canvas === canvasId &&
        (!canvas ||
          canvas.kind === "dc" ||
          !files.length ||
          files.includes(file))
      ) {
        return board.id;
      }
      if (
        !board.canvas &&
        canvas &&
        canvas.kind !== "dc" &&
        files.includes(file)
      ) {
        return board.id;
      }
    }

    return null;
  }

  options.canvases.forEach((canvas) => {
    const canvasBoards =
      canvas.kind === "dc" ? canvas.boards.slice(0, 1) : canvas.boards;

    canvasBoards.forEach((canvasBoard) => {
      if (catalogueBoardFor(canvas.id, canvasBoard.file)) return;

      const board: ProjectDesignBoard = {
        id:
          "auto-" +
          options.slug(
            canvas.id + (canvas.kind === "dc" ? "" : "-" + canvasBoard.file),
          ),
        title: canvas.kind === "dc" ? canvas.title : canvasBoard.title,
        files: canvas.kind === "dc" ? [] : [canvasBoard.file],
        tier: "",
        use: "",
        canvas: canvas.id,
        auto: true,
      };
      boards.push(board);
      boardById[board.id] = board;
    });
  });

  const screens = Object.create(null) as Record<string, ProjectScreen>;
  options.designScreens.forEach((screen) => {
    const board = catalogueBoardFor(screen.canvas, screen.board);
    if (board) screens[screen.code] = { board, label: screen.label };
  });

  Object.keys(options.projectScreens || {}).forEach((code) => {
    const screen = options.projectScreens![code]!;
    screens[code] = { board: screen[0], label: screen[1] };
  });

  boards.forEach((board) => {
    if (board.auto) {
      board.screens = Object.keys(screens).filter(
        (code) => screens[code]!.board === board.id,
      );
    }
  });

  return { boards, boardById, screens, boardsOf: membership(boards, options) };
}

/**
 * A board holds the whole canvas it names, or, naming none, the files it lists.
 * A file name can repeat on another canvas: it goes with the other files of the board.
 */
function membership(
  boards: readonly ProjectDesignBoard[],
  { canvases }: DesignCatalogueOptions,
): DesignCatalogue["boardsOf"] {
  const files = new Map(
    canvases.map((canvas) => [
      canvas.id,
      new Set(canvas.boards.map((board) => board.file)),
    ]),
  );
  const has = (canvasId: string, file: string) =>
    !!files.get(canvasId)?.has(file);
  const homes = new Map(
    boards.map((board) => {
      const shared = (canvasId: string) =>
        (board.files || []).filter((file) => has(canvasId, file)).length;
      const [home] = [...files.keys()].sort((a, b) => shared(b) - shared(a));
      return [board.id, home];
    }),
  );
  const known = new Map<string, readonly string[]>();
  return (canvasId, file) => {
    const key = `${canvasId}\n${file}`;
    let ids = known.get(key);
    if (!ids) {
      ids = boards
        .filter((board) => {
          if (board.canvas) return board.canvas === canvasId;
          const home = homes.get(board.id);
          return (
            !!board.files?.includes(file) &&
            has(canvasId, file) &&
            (canvasId === home || !home || !has(home, file))
          );
        })
        .map((board) => board.id);
      known.set(key, ids);
    }
    return ids;
  };
}

function isLiveBinding(
  binding: DesignBinding,
  canvases: readonly DesignCanvas[],
): boolean {
  if (binding.step == null) return false;

  const canvas = canvases.find((item) => item.id === binding.canvas);
  const board = canvas?.boards.find((item) => item.file === binding.board);
  return !!(board && board.live);
}

/** Check whether a feature has a walkthrough binding on a live design board. */
export function hasLiveBinding(
  bindings: readonly DesignBinding[],
  canvases: readonly DesignCanvas[],
): boolean {
  return bindings.some((binding) => isLiveBinding(binding, canvases));
}

/** Resolve the design board used to explain a feature's derived status. */
export function bindingStatusSource(
  bindings: readonly DesignBinding[],
  canvases: readonly DesignCanvas[],
  status: string,
): string {
  const eligible = bindings.filter(
    (binding) => status === "drawn" || binding.step != null,
  );
  const pick =
    (status === "live"
      ? eligible.find((binding) => isLiveBinding(binding, canvases))
      : eligible[0]) || bindings[0];

  if (!pick) return "the design";

  const canvas = canvases.find((item) => item.id === pick.canvas);
  const board = canvas?.boards.find((item) => item.file === pick.board);
  return board ? board.title : pick.board;
}
