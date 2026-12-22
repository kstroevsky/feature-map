module.exports = {
  forbidden: [
    {
      name: "no-circular-imports",
      severity: "error",
      from: {
        path: "^(apps/panel/|packages/|hooks/|scripts/|tool/)",
      },
      to: { circular: true },
    },
    {
      name: "application-does-not-depend-on-tooling-or-fixtures",
      severity: "error",
      from: { path: "^apps/panel/src/" },
      to: {
        path: "^(apps/panel/dev/|packages/fixtures/|scripts/|tool/|hooks/|agents/)",
      },
    },
    {
      name: "application-state-depends-on-ports-not-platform-adapters",
      severity: "error",
      from: { path: "^apps/panel/src/state/" },
      to: { path: "^apps/panel/src/platform/" },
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
    {
      name: "tool-runtime-does-not-depend-on-workspace-sources",
      severity: "error",
      from: { path: "^tool/(?!test/)" },
      to: { path: "^(apps/|packages/|hooks/|agents/|scripts/)" },
    },
    {
      name: "hooks-do-not-depend-on-page-or-cli-infrastructure",
      severity: "error",
      from: { path: "^hooks/" },
      to: { path: "^(apps/|tool/|scripts/|packages/fixtures/)" },
    },
    {
      name: "fixtures-do-not-depend-on-product-or-host-runtime",
      severity: "error",
      from: { path: "^packages/fixtures/" },
      to: { path: "^(apps/|hooks/|agents/|scripts/)" },
    },
    {
      name: "build-scripts-do-not-depend-on-production-ui",
      severity: "error",
      from: { path: "^scripts/" },
      to: { path: "^apps/panel/src/" },
    },
  ],
  options: {
    doNotFollow: { path: "node_modules" },
    tsConfig: { fileName: "apps/panel/tsconfig.json" },
  },
};
