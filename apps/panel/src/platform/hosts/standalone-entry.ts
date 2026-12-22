import {
  createStandaloneHost,
  type StandaloneHostOptions,
  type StandalonePageHost,
} from "./standalone";

interface StandaloneWindow extends Window {
  __FEATURE_MAP_STANDALONE__?: StandaloneHostOptions;
  FeatureMapStandaloneHost?: {
    createStandaloneHost: typeof createStandaloneHost;
    host: StandalonePageHost;
    ready: Promise<void>;
  };
  FeatureMapPanel?: {
    connectWith?: (db: unknown, user: unknown) => Promise<unknown>;
  };
}

const win = window as StandaloneWindow;
const host = createStandaloneHost(win.__FEATURE_MAP_STANDALONE__ || {});

const ready = (async () => {
  const [db, user] = await Promise.all([host.database(), host.identity()]);
  if (
    win.FeatureMapPanel &&
    typeof win.FeatureMapPanel.connectWith === "function"
  ) {
    await win.FeatureMapPanel.connectWith(db, user);
  }
})();
// Prevent unhandledrejection in normal browser loads when nothing explicitly awaits ready.
ready.catch(() => {});

win.FeatureMapStandaloneHost = Object.freeze({
  createStandaloneHost,
  host,
  ready,
});

export { createStandaloneHost, host, ready };
