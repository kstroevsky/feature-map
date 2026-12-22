import { createDesignPreviewEngine } from "./engine";
import type { FeatureBindApi } from "./types";

(window as unknown as Window & { FeatureBind: FeatureBindApi }).FeatureBind =
  createDesignPreviewEngine();
