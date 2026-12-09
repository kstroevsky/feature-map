import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { gunzipSync } from "node:zlib";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const archive = join(root, "scripts", "types", "claude-code-2.1.337.d.ts.gz");
const destination = join(root, ".hooks-typecheck", "claude-code", "index.d.ts");
const expectedHash =
  "7e29b6073511991aa9cdabc8b88563f01f546c9bf69697a8b5131d21c4ab4549";

const declarations = gunzipSync(readFileSync(archive));
const actualHash = createHash("sha256").update(declarations).digest("hex");
if (actualHash !== expectedHash) {
  throw new Error(
    "The checked-in Claude Code 2.1.337 type snapshot has changed",
  );
}

mkdirSync(dirname(destination), { recursive: true });
writeFileSync(destination, declarations);
