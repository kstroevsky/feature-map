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
      name: "core-does-not-depend-on-application-or-infrastructure",
      severity: "error",
      from: { path: "^packages/core/" },
      to: { path: "^(apps/|tool/|scripts/|hooks/|agents/|packages/fixtures/)" },
    },
    {
      name: "contracts-do-not-depend-on-application-core-or-infrastructure",
      severity: "error",
      from: { path: "^packages/contracts/" },
      to: {
        path: "^(apps/|tool/|scripts/|hooks/|agents/|packages/(core|fixtures)/)",
      },
    },
  ],
  options: {
    doNotFollow: { path: "node_modules" },
    tsConfig: { fileName: "apps/panel/tsconfig.json" },
  },
};
