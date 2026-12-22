import { createStore } from "zustand/vanilla";

export function bindLegacyFields<T extends object, K extends keyof T>(
  target: T,
  fields: readonly K[],
) {
  fields.forEach((field) => {
    const descriptor = Object.getOwnPropertyDescriptor(target, field);
    if (descriptor && !descriptor.configurable) {
      throw new TypeError(
        `Cannot bind non-configurable legacy field "${String(field)}"`,
      );
    }
  });

  const store = createStore<Pick<T, K>>(
    () =>
      Object.fromEntries(fields.map((field) => [field, target[field]])) as Pick<
        T,
        K
      >,
  );

  fields.forEach((field) => {
    const descriptor = Object.getOwnPropertyDescriptor(target, field);
    Object.defineProperty(target, field, {
      configurable: true,
      enumerable: descriptor?.enumerable ?? true,
      get: () => store.getState()[field],
      set: (value: T[K]) => {
        if (store.getState()[field] === value) return;
        store.setState({ [field]: value } as Pick<T, K>);
      },
    });
  });

  return store;
}
