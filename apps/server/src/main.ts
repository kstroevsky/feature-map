import path from "node:path";
import { fileURLToPath } from "node:url";
import { HELP, readOptions } from "./options";
import { ownerLink, restoreFile, start } from "./run";

const say = (line: string) => console.log(line);

async function main(): Promise<void> {
  const options = readOptions(process.argv.slice(2));
  switch (options.command) {
    case "help":
      return say(HELP);
    case "restore":
      return restoreFile(options, say);
    case "owner-link":
      return ownerLink(options, say);
    case "start": {
      const here = path.dirname(fileURLToPath(import.meta.url));
      const running = await start(options, path.join(here, "page.js"), say);
      for (const signal of ["SIGINT", "SIGTERM"] as const) {
        process.once(signal, () => {
          void running.close().then(() => process.exit(0));
        });
      }
    }
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
