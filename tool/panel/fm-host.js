/* Generated from apps/panel/src/platform/hosts/entry.ts. */
(function (global) {
  "use strict";
"use strict";
var FeatureMapHostExports = (() => {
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

  // apps/panel/src/platform/hosts/entry.ts
  var entry_exports = {};
  __export(entry_exports, {
    detect: () => detect,
    fromServices: () => fromServices
  });

  // apps/panel/src/platform/hosts/claude.ts
  function databasePort(native) {
    return {
      collection(name) {
        const collection = native.collection(name);
        return {
          onSnapshot: (next, error) => collection.onSnapshot(next, error),
          doc(id) {
            const document = collection.doc(id);
            const port = {
              set: (value) => document.set(value),
              delete: () => document.delete()
            };
            if (document.get) port.get = () => document.get();
            return port;
          }
        };
      }
    };
  }
  function identityPort(native) {
    const port = {
      id: () => native.id(),
      can: (permission) => native.can(permission)
    };
    if (native.profiles) port.profiles = (ids) => native.profiles(ids);
    return port;
  }
  function commentsPort(native) {
    const port = {
      anchorFor: (element) => native.anchorFor(element),
      sendToClaude: (request) => native.sendToClaude(request),
      canSendToClaude: () => native.canSendToClaude()
    };
    if (native.openComposer) {
      port.openComposer = (options) => native.openComposer(options);
    }
    return port;
  }
  function createHost(provider) {
    return {
      async database() {
        const service = await provider("db");
        return service && typeof service.collection === "function" ? databasePort(service) : null;
      },
      async identity() {
        const service = await provider("user");
        return service && typeof service.id === "function" ? identityPort(service) : null;
      },
      async inference() {
        const service = await provider("sample");
        return typeof service === "function" ? service : null;
      },
      async comments() {
        const service = await provider("comments");
        return service && typeof service.anchorFor === "function" && typeof service.sendToClaude === "function" && typeof service.canSendToClaude === "function" ? commentsPort(service) : null;
      }
    };
  }
  function detectClaudeHost(environment) {
    const claude = environment.claude;
    if (!claude || typeof claude.use !== "function") return null;
    return createHost((name) => claude.use(name));
  }
  function createDevelopmentHost(services) {
    return createHost(async (name) => {
      var _a;
      return (_a = services[name]) != null ? _a : null;
    });
  }

  // apps/panel/src/platform/hosts/entry.ts
  var detect = () => detectClaudeHost(
    window
  );
  var fromServices = createDevelopmentHost;
  return __toCommonJS(entry_exports);
})();
  global.FMHost = Object.freeze(FeatureMapHostExports);
})(window);
