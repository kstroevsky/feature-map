module.exports = {
  forbidden: [
    {
      name: "no-circular-imports",
      severity: "error",
      from: {
        path: "^(apps/panel/src/|packages/core/|packages/contracts/|hooks/)",
      },
      to: { circular: true },
    },
    {
      name: "application-does-not-depend-on-tooling-or-fixtures",
      severity: "error",
      from: { path: "^apps/panel/src/" },
      to: { path: "^(apps/panel/dev/|packages/fixtures/|scripts/|tool/)" },
    },
    {
      name: "shared-packages-do-not-depend-on-app-or-host-infrastructure",
      severity: "error",
      from: { path: "^packages/(?!fixtures/)[^/]+/" },
      to: { path: "^(apps/|tool/|scripts/|hooks/|agents/|packages/fixtures/)" },
    },
    {
      name: "contracts-do-not-depend-on-core",
      severity: "error",
      from: { path: "^packages/contracts/" },
      to: { path: "^packages/core/" },
    },
  ],
  options: {
    doNotFollow: { path: "node_modules" },
    tsConfig: { fileName: "apps/panel/tsconfig.json" },
  },
};
