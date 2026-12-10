export interface ProjectSourceBoard {
  id: string;
  title: string;
  aliases?: readonly string[];
}

export interface ProjectSourceScreen {
  board: string;
  label?: string | undefined;
}

export interface ProjectSourcePattern {
  pattern: string;
  board: string;
  strip?: string;
}

export interface FeatureSourceResolverOptions {
  boards: readonly ProjectSourceBoard[];
  screens?: Readonly<Record<string, ProjectSourceScreen>>;
  sourceAliases?: Readonly<Record<string, readonly string[]>>;
  sourcePatterns?: readonly ProjectSourcePattern[];
  docs?: Readonly<Record<string, unknown>>;
}

export type ResolvedFeatureSource =
  | { board: string; code?: string | null; label?: string | undefined }
  | { doc: string }
  | { raw: string };

/** Build the project's ordered source resolver from its boards and settings. */
export function createFeatureSourceResolver(
  options: FeatureSourceResolverOptions,
): (source: string) => ResolvedFeatureSource[] {
  const boardByName = new Map<string, string>();
  options.boards.forEach((board) => {
    boardByName.set(board.title, board.id);
    (board.aliases || []).forEach((alias) => {
      boardByName.set(alias, board.id);
    });
  });

  const screens = new Map(Object.entries(options.screens || {}));
  const sourceAliases = new Map(Object.entries(options.sourceAliases || {}));
  const sourcePatterns = (options.sourcePatterns || []).map(
    (sourcePattern) => ({
      expression: new RegExp(sourcePattern.pattern),
      board: sourcePattern.board,
      strip: sourcePattern.strip ? new RegExp(sourcePattern.strip) : null,
    }),
  );
  const documents = new Set(
    Object.entries(options.docs || {})
      .filter(([, value]) => Boolean(value))
      .map(([key]) => key),
  );

  return (source) =>
    source
      .split(/\s*·\s*/)
      .filter(Boolean)
      .flatMap((rawToken): ResolvedFeatureSource[] => {
        const token = rawToken.trim();
        const screen = screens.get(token);
        if (screen) {
          return [{ board: screen.board, code: token, label: screen.label }];
        }

        const match = /^(.+) (\S+)$/.exec(token);
        if (match) {
          const board = boardByName.get(match[1]!);
          const screen = screens.get(match[2]!);
          if (board && (screen || /\d/.test(match[2]!))) {
            return [
              {
                board,
                code: match[2]!,
                label: screen ? screen.label : "",
              },
            ];
          }
        }

        const aliasedBoards = sourceAliases.get(token);
        if (aliasedBoards) {
          return aliasedBoards.map((board) => ({ board }));
        }

        for (const pattern of sourcePatterns) {
          if (pattern.expression.test(token)) {
            const code = pattern.strip ? token.replace(pattern.strip, "") : "";
            return [{ board: pattern.board, code: code || null }];
          }
        }

        const board = boardByName.get(token);
        if (board) return [{ board }];
        if (documents.has(token)) return [{ doc: token }];
        return [{ raw: token }];
      });
}
