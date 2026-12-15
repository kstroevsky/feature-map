// Synthetic project definitions for the disposable development server.
export const scenarios = {
  sample: {
    name: "Sample product",
    phases: ["Ready", "Later"],
    features: [
      {
        name: "Explore feature map",
        area: "Onboarding",
        phase: "ready",
        status: "drawn",
      },
      {
        name: "Review a feature",
        area: "Planning",
        phase: "later",
        status: "planned",
      },
      {
        name: "Connect related features",
        area: "Planning",
        phase: "later",
        status: "planned",
      },
    ],
  },
  empty: { name: "Empty product", phases: ["Ready", "Later"], features: [] },
  early: {
    name: "Early-stage product",
    phases: ["Now", "Later"],
    features: Array.from({ length: 8 }, (_, i) => ({
      name: `Hypothesis ${i + 1}`,
      area: i < 4 ? "Discovery" : "Experiments",
      phase: "later",
      status: "planned",
    })),
  },
  mature: {
    name: "Mature product",
    phases: ["Ready", "Later"],
    features: Array.from({ length: 32 }, (_, i) => ({
      name: `Capability ${i + 1}`,
      area: ["Accounts", "Navigation", "Sharing", "Settings"][i % 4],
      phase: "ready",
      status: i % 3 ? "drawn" : "clickable",
    })),
  },
  large: {
    name: "Large product",
    phases: ["Ready", "Later"],
    features: Array.from({ length: 240 }, (_, i) => ({
      name: `Feature ${i + 1}`,
      area: `Area ${Math.floor(i / 30) + 1}`,
      phase: i % 2 ? "later" : "ready",
      status: i % 3 ? "planned" : "drawn",
    })),
  },
  localized: {
    name: "Продукт для разных платформ",
    phases: ["Ready", "Later"],
    features: [
      {
        id: "profile-settings",
        name: "Настройки и параметры доступа для нескольких устройств и рабочих пространств",
        area: "Профиль",
        phase: "ready",
        status: "drawn",
      },
      {
        id: "small-screen-search",
        name: "Поиск и фильтрация пользовательских сценариев на маленьких экранах",
        area: "Навигация",
        phase: "later",
        status: "planned",
      },
      {
        id: "cross-platform-review",
        name: "Cross-platform review on mobile and desktop",
        area: "Платформы",
        phase: "later",
        status: "planned",
      },
    ],
  },
  "missing-bindings": {
    name: "Unbound design",
    phases: ["Ready", "Later"],
    boards: [],
    features: [
      {
        id: "unbound-screen",
        name: "Unbound screen",
        area: "Navigation",
        phase: "ready",
        status: "drawn",
      },
      {
        id: "future-screen",
        name: "Future screen",
        area: "Navigation",
        phase: "later",
        status: "planned",
      },
    ],
  },
  "multi-platform": {
    name: "Cross-platform rehearsal",
    phases: ["Ready", "Later"],
    boards: [
      { file: "Android.html", title: "Rehearsal · Android", w: 412, h: 915 },
      { file: "iOS.html", title: "Rehearsal · iOS", w: 393, h: 852 },
    ],
    features: [
      {
        id: "app-01",
        name: "Start a rehearsal",
        area: "Practice",
        phase: "ready",
        status: "drawn",
      },
      {
        id: "app-02",
        name: "Save a rehearsal",
        area: "Practice",
        phase: "later",
        status: "planned",
      },
    ],
  },
  "conflicting-designs": {
    name: "Competing report designs",
    phases: ["Ready", "Later"],
    boards: [
      { file: "Summary.html", title: "Generate PDF summary", w: 800, h: 500 },
      { file: "Archive.html", title: "Download CSV archive", w: 800, h: 500 },
    ],
    features: [
      {
        id: "report-export",
        name: "Export report",
        area: "Reports",
        desc: "Export the report as a reusable file.",
        phase: "ready",
        status: "drawn",
      },
      {
        id: "breadcrumbs",
        name: "Workspace navigation",
        area: "Navigation",
        phase: "ready",
        status: "drawn",
      },
    ],
  },
  "flow-preview": {
    name: "User flow preview",
    phases: ["Ready", "Later"],
    boards: [{ file: "Summary.html", title: "Report summary", w: 800, h: 500 }],
    features: [
      {
        id: "report-export",
        name: "Export report",
        area: "Reports",
        phase: "ready",
        status: "drawn",
      },
      {
        id: "share-report",
        name: "Share report",
        area: "Reports",
        phase: "later",
        status: "planned",
      },
    ],
    plan: {
      boards: [
        {
          id: "report-summary",
          title: "Report summary",
          canvas: "sample",
          files: ["Summary.html"],
        },
      ],
      screens: {
        reportSummary: ["report-summary", "Report summary"],
      },
      flows: [
        {
          id: "export-report",
          title: "Export a report",
          persona: "Workspace admin",
          goal: "Download a report and share it with teammates.",
          steps: [
            {
              title: "Open Reports",
              does: "Find the report to export.",
              screen: "reportSummary",
              features: ["report-export"],
            },
            {
              title: "Choose a format",
              does: "Select PDF or CSV.",
              screen: "missing-screen",
              features: ["share-report"],
              gap: "The export format is not connected to a design yet.",
            },
          ],
        },
        {
          id: "share-report",
          title: "Share the report",
          persona: "Team member",
          goal: "Send a report to the rest of the team.",
          steps: [
            {
              title: "Open sharing",
              does: "Choose teammates who should receive the report.",
              screen: "reportSummary",
              features: ["share-report"],
            },
          ],
        },
      ],
    },
  },
  "broken-preview": {
    name: "Design with missing runtime content",
    phases: ["Ready", "Later"],
    boards: [
      { file: "Broken.html", title: "Runtime-cleared design", w: 800, h: 500 },
    ],
    clearBoardOnLoad: true,
    rules: [
      {
        canvas: "sample",
        file: "Broken.html",
        find: { tag: "button", text: "Runtime-cleared design", nth: 1, of: 1 },
        feature: "broken-screen",
      },
    ],
    features: [
      {
        id: "broken-screen",
        name: "Screen with failed preview",
        area: "Navigation",
        phase: "ready",
        status: "drawn",
      },
    ],
  },
  ...Object.fromEntries(
    ["offline", "read-only", "concurrent-modification"].map((hostMode) => [
      hostMode,
      {
        name: `Host simulation · ${hostMode}`,
        phases: ["Ready", "Later"],
        hostMode,
        features: [
          {
            id: "profile-edit",
            name: "Edit profile",
            area: "Account",
            phase: "ready",
            status: "drawn",
          },
          {
            id: "settings-review",
            name: "Review settings",
            area: "Account",
            phase: "later",
            status: "planned",
          },
        ],
      },
    ]),
  ),
};
