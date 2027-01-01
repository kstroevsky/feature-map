/** The script that the self-hosted server adds to the map: it connects the page and adds comments. */
import { createServerLink } from "./link";
import { createServerPorts } from "./ports";
import { mountDock } from "./ui/mount";

interface Panel {
  connectWith(
    db: unknown,
    user: unknown,
    services: Record<string, unknown>,
  ): Promise<unknown>;
}

const link = createServerLink({
  fetch: (url, init) => fetch(url, init),
  EventSource,
});
mountDock(link);

void link.ready.then(() => {
  const { db, user, sample } = createServerPorts(link);
  const panel = window.FeatureMapPanel as unknown as Panel | undefined;
  return panel?.connectWith(db, user, { sample });
});
