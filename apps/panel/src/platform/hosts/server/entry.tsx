import { createServerLink } from "./link";
import { createServerPorts } from "./ports";

interface ServerWindow extends Window {
  FeatureMapPanel?: {
    connectWith(
      db: unknown,
      user: unknown,
      services: Record<string, unknown>,
    ): Promise<unknown>;
  };
}

const link = createServerLink({
  fetch: (url, init) => fetch(url, init),
  EventSource,
});

void link.ready.then(() => {
  const { db, user, sample } = createServerPorts(link);
  return (window as ServerWindow).FeatureMapPanel?.connectWith(db, user, {
    sample,
  });
});
