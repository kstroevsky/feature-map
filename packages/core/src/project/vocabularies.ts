export interface ProjectPhaseDefinition {
  k: string;
  t: string;
  s?: string;
  short?: string;
}

export interface ProjectStatusDefinition {
  k: string;
  t: string;
  s?: string;
}

export interface ProjectPriorityDefinition {
  k: string;
  t: string;
  exclude?: boolean;
}

export interface ProjectPlatformDefinition {
  k: string;
  t: string;
  match?: string;
}

export interface ProjectVocabularySource {
  phases?: readonly ProjectPhaseDefinition[] | null;
  currentPhase?: string | null;
  words?: Readonly<Record<string, string>> | null;
  statuses?: readonly ProjectStatusDefinition[] | null;
  priorities?: readonly ProjectPriorityDefinition[] | null;
  platforms?: readonly ProjectPlatformDefinition[] | null;
  readyText?: string | null;
  tiers?: readonly string[] | null;
  designStatus?: "bindings" | "list" | null;
}

export interface ProjectVocabularies {
  phases: ProjectPhaseDefinition[];
  phaseByKey: Record<string, ProjectPhaseDefinition>;
  currentPhase: string;
  phaseOrder: Record<string, number>;
  words: Record<string, string>;
  statuses: ProjectStatusDefinition[];
  statusByKey: Record<string, ProjectStatusDefinition>;
  statusOrder: Record<string, number>;
  priorities: ProjectPriorityDefinition[];
  priorityByKey: Record<string, ProjectPriorityDefinition>;
  platforms: ProjectPlatformDefinition[];
  readyText: string;
  tiers: string[];
  designStatus: "bindings" | "list";
}

const DEFAULT_PHASES: ProjectPhaseDefinition[] = [
  { k: "1", t: "Phase 1", s: "" },
  { k: "2", t: "Phase 2", s: "" },
  { k: "3", t: "Phase 3", s: "" },
  { k: "-", t: "Not phased", s: "No phase yet" },
];

const DEFAULT_WORDS: Record<string, string> = {
  liveNote: "On the live board: ",
  canvasNote: "On the canvas: ",
  liveSource: "a walkthrough on a live board",
  gap: "Live with gaps",
  designsAssume: "The designs assume",
  designsDefault: "The designs may show a default",
  flowsSource: "Claude drafted these from the project's materials",
};

const DEFAULT_STATUSES: ProjectStatusDefinition[] = [
  { k: "live", t: "Live", s: "Works in a live build of the design" },
  { k: "clickable", t: "Clickable", s: "Working buttons on the design" },
  { k: "drawn", t: "Drawn", s: "Drawn, not clickable" },
  { k: "none", t: "Not drawn", s: "Described only" },
];

const DEFAULT_PRIORITIES: ProjectPriorityDefinition[] = [
  { k: "must", t: "Must" },
  { k: "should", t: "Should" },
  { k: "could", t: "Could" },
  { k: "wont", t: "Won't", exclude: true },
];

/** Resolve project-specific vocabularies and their lookup/order indexes. */
export function resolveProjectVocabularies(
  project: ProjectVocabularySource,
): ProjectVocabularies {
  const configuredPhases =
    project.phases && project.phases.length ? project.phases : DEFAULT_PHASES;
  const phases = configuredPhases.map((phase) => ({ ...phase }));

  if (!phases.some((phase) => phase.k === "-")) {
    phases.push({ k: "-", t: "Not phased", s: "No phase yet" });
  }

  const phaseByKey = Object.create(null) as Record<
    string,
    ProjectPhaseDefinition
  >;
  const phaseOrder = Object.create(null) as Record<string, number>;
  phases.forEach((phase, index) => {
    phaseByKey[phase.k] = phase;
    phaseOrder[phase.k] = phase.k === "-" ? 999 : index;
  });

  const currentPhase =
    project.currentPhase && phaseByKey[project.currentPhase]
      ? project.currentPhase
      : (phases.find((phase) => phase.k !== "-")?.k ?? "-");

  const words = { ...DEFAULT_WORDS, ...(project.words || {}) };
  const statuses = (project.statuses || DEFAULT_STATUSES).map((status) => ({
    ...status,
  }));
  const statusByKey = Object.create(null) as Record<
    string,
    ProjectStatusDefinition
  >;
  const statusOrder = Object.create(null) as Record<string, number>;
  statuses.forEach((status, index) => {
    statusByKey[status.k] = status;
    statusOrder[status.k] = index;
  });

  const priorities = (project.priorities || DEFAULT_PRIORITIES)
    .filter((priority) => priority.k)
    .map((priority) => ({ ...priority }))
    .concat([{ k: "", t: "Not set" }]);
  const priorityByKey = Object.create(null) as Record<
    string,
    ProjectPriorityDefinition
  >;
  priorities.forEach((priority) => {
    priorityByKey[priority.k] = priority;
  });

  return {
    phases,
    phaseByKey,
    currentPhase,
    phaseOrder,
    words,
    statuses,
    statusByKey,
    statusOrder,
    priorities,
    priorityByKey,
    platforms: (project.platforms || []).map((platform) => ({ ...platform })),
    readyText: project.readyText || "ready to build",
    tiers: [...(project.tiers || [])],
    designStatus: project.designStatus || "bindings",
  };
}
