/* Generated from apps/panel/src/state/entry.ts. */
(function (global) {
  "use strict";
"use strict";
var FeatureMapStateExports = (() => {
  var __defProp = Object.defineProperty;
  var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __export = (target, all) => {
    for (var name in all)
      __defProp(target, name, { get: all[name], enumerable: true });
  };
  var __copyProps = (to, from, except, desc) => {
    if (from && typeof from === "object" || typeof from === "function") {
      for (let key of __getOwnPropNames(from))
        if (!__hasOwnProp.call(to, key) && key !== except)
          __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
    }
    return to;
  };
  var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

  // apps/panel/src/state/entry.ts
  var entry_exports = {};
  __export(entry_exports, {
    createWorkspaceHistory: () => createWorkspaceHistory,
    createWorkspaceSelection: () => createWorkspaceSelection,
    createWorkspaceViewer: () => createWorkspaceViewer
  });

  // node_modules/.pnpm/zustand@5.1.0_@types+react@19.3.3_react@19.3.1_use-sync-external-store@1.7.0_react@19.3.1_/node_modules/zustand/esm/vanilla.mjs
  var createStoreImpl = (createState) => {
    let state;
    const listeners = /* @__PURE__ */ new Set();
    const setState = (partial, replace) => {
      const nextState = typeof partial === "function" ? partial(state) : partial;
      if (!Object.is(nextState, state)) {
        const previousState = state;
        state = (replace != null ? replace : typeof nextState !== "object" || nextState === null) ? nextState : Object.assign({}, state, nextState);
        listeners.forEach((listener) => listener(state, previousState));
      }
    };
    const getState = () => state;
    const getInitialState = () => initialState;
    const subscribe = (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    };
    const api = { setState, getState, getInitialState, subscribe };
    const initialState = state = createState(setState, getState, api);
    return api;
  };
  var createStore = ((createState) => createState ? createStoreImpl(createState) : createStoreImpl);

  // apps/panel/src/state/workspace-selection.ts
  function createWorkspaceSelection() {
    return createStore((set) => ({
      selectedIds: Object.freeze([]),
      setSelectedIds(ids) {
        set({ selectedIds: Object.freeze([...ids]) });
      },
      toggleSelectedId(id) {
        set((state) => ({
          selectedIds: Object.freeze(
            state.selectedIds.includes(id) ? state.selectedIds.filter((selected) => selected !== id) : [...state.selectedIds, id]
          )
        }));
      }
    }));
  }

  // apps/panel/src/state/workspace-viewer.ts
  function createWorkspaceViewer(initial) {
    return createStore((set) => ({
      ...initial,
      layers: Object.freeze({ ...initial.layers }),
      setLayout(layout) {
        set({ layout });
      },
      setLayers(layers) {
        set({ layers: Object.freeze({ ...layers }) });
      },
      toggleLayer(layer) {
        set((state) => ({
          layers: Object.freeze({
            ...state.layers,
            [layer]: !state.layers[layer]
          })
        }));
      },
      setRail(rail) {
        set({ rail });
      },
      setFlow(flow) {
        set({ flow });
      },
      chooseFlow(flow) {
        set((state) => ({
          flow,
          layers: Object.freeze({ ...state.layers, flow: true })
        }));
      }
    }));
  }

  // apps/panel/src/state/workspace-history.ts
  function createWorkspaceHistory() {
    return createStore((set) => ({
      undo: Object.freeze([]),
      redo: Object.freeze([]),
      replaceHistory(history) {
        set((current) => {
          if (current.undo === history.undo && current.redo === history.redo) {
            return current;
          }
          return {
            undo: Object.freeze([...history.undo]),
            redo: Object.freeze([...history.redo])
          };
        });
      }
    }));
  }
  return __toCommonJS(entry_exports);
})();
  global.FMState = Object.freeze(FeatureMapStateExports);
})(window);
