module.exports = {
  forbidden: [
    {
      name: "no-circular-imports",
      severity: "error",
      from: {},
      to: { circular: true }
    },
    {
      name: "core-does-not-depend-on-app",
      severity: "error",
      from: { path: "^packages/core/" },
      to: { path: "^apps/" }
    },
    {
      name: "contracts-do-not-depend-on-app-or-core",
      severity: "error",
      from: { path: "^packages/contracts/" },
      to: { path: "^(apps/|packages/core/)" }
    }
  ],
  options: { doNotFollow: { path: "node_modules" }, tsConfig: { fileName: "apps/panel/tsconfig.json" } }
};
