/** The agent-side Artifact surface. The page's window.claude host is independent. */
export type ArtifactResponse = {
  deny?: string;
  isError?: boolean;
  text?: string;
  result?: Record<string, unknown>;
};

export type PublishFiles = Record<string, string>;

export interface ArtifactPort {
  readonly driver: string;
  listFiles(url: string): Promise<ArtifactResponse>;
  readFile(
    url: string,
    filePath: string,
    outDir: string,
  ): Promise<ArtifactResponse>;
  listCollection(url: string, collection: string): Promise<ArtifactResponse>;
  publish(
    url: string,
    pagePath: string,
    files: PublishFiles,
    baseVersion?: string,
  ): Promise<ArtifactResponse>;
}

type ToolCall = (request: Record<string, unknown>) => Promise<ArtifactResponse>;

/** Preserve the exact built-in calls, response shapes and error flags used by the existing mod. */
export function builtInArtifactPort(call: ToolCall): ArtifactPort {
  return {
    driver: "built-in Artifact / ArtifactData",
    listFiles: (url) =>
      call({ tool: "Artifact", action: "list", scope: "files", url }),
    readFile: (url, filePath, outDir) =>
      call({
        tool: "Artifact",
        action: "read",
        url,
        path: filePath,
        out_dir: outDir,
      }),
    listCollection: (url, collection) =>
      call({
        tool: "ArtifactData",
        action: "list",
        url,
        collection,
        query: { limit: 1000 },
      }),
    publish: async (url, pagePath, files, baseVersion) => {
      if (baseVersion !== undefined) {
        throw new Error(
          "Built-in Artifact publish version preconditions have not been verified",
        );
      }
      return call({
        tool: "Artifact",
        action: "publish",
        url,
        file_path: pagePath,
        files,
      });
    },
  };
}
