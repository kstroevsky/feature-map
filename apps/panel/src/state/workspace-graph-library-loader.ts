const G6_URL = "https://cdn.jsdelivr.net/npm/@antv/g6@5.1.1/dist/g6.min.js";
// Pin the reviewed 5.1.1 build. The 5.2.1 and 5.3.1 releases are affected by MAL-2026-3982.
const G6_SRI =
  "sha384-UD8c5szelcdeclSWhUiFuz1tiZeIweaJygrWmWcSllSAfocHUyRyQZ5iiQ0J1MGm";

export interface WorkspaceGraphLibraryLoaderOptions<Library> {
  document: Document;
  search(): string;
  getLibrary(): Library | null | undefined;
}

/** Load the pinned G6 build once, with a local-file override for offline tests. */
export function createWorkspaceGraphLibraryLoader<Library>(
  options: WorkspaceGraphLibraryLoaderOptions<Library>,
): () => Promise<Library> {
  let pending: Promise<Library> | null = null;

  return function load() {
    const loaded = options.getLibrary();
    if (loaded) return Promise.resolve(loaded);
    if (pending) return pending;

    const script = options.document.createElement("script");
    script.src = /[?&]g6=local\b/.test(options.search()) ? "g6.min.js" : G6_URL;
    script.integrity = G6_SRI;
    script.crossOrigin = "anonymous";
    script.async = true;

    let resolveLoad!: (library: Library) => void;
    let rejectLoad!: (reason?: unknown) => void;
    const request = new Promise<Library>((resolve, reject) => {
      resolveLoad = resolve;
      rejectLoad = reject;
    });
    pending = request;

    script.onload = () => {
      const library = options.getLibrary();
      if (library) resolveLoad(library);
      else {
        pending = null;
        rejectLoad(new Error("G6 missing"));
      }
    };
    script.onerror = () => {
      pending = null;
      rejectLoad(new Error("G6 did not load"));
    };

    try {
      options.document.head.appendChild(script);
    } catch (error) {
      pending = null;
      rejectLoad(error);
    }

    return request;
  };
}
