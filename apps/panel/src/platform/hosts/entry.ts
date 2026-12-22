import { createDevelopmentHost, detectClaudeHost } from "./claude";

// Compiled to a classic script and inlined with the legacy panel.
export const detect = () =>
  detectClaudeHost(
    window as Window & {
      claude?: { use?: (name: string) => Promise<unknown> };
    },
  );
export const fromServices = createDevelopmentHost;
