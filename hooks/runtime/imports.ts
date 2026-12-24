import { change } from "./git";
import type { Ctx } from "./project";

/**
 * A project whose config names its checklist and test runs (`"import": { "checklist": …, "runs": … }`) gets them
 * re-read at session start and with every design change: features matched by code, results per platform.
 * Returns what changed, or null when nothing did.
 */
let issuesNote = "";
export function getIssuesNote(): string {
  return issuesNote;
}
export async function importInto($: any, c: Ctx): Promise<string[] | null> {
  issuesNote = "";
  if (!c.cfg.import) return null;
  // Issues come from GitHub through gh (the project's own remote); without gh or a remote they are left out, said once.
  const extra: string[] = [];
  if (c.cfg.import.issues) {
    const g = await $.process.run(
      [
        "gh",
        "issue",
        "list",
        "--state",
        "all",
        "--limit",
        "1000",
        "--json",
        "number,title,labels,state,url",
      ],
      { cwd: c.root, timeoutMs: 60000 },
    );
    if (g.exitCode === 0) {
      await $.fs.write(`${c.pullDir}/issues.json`, g.stdout);
      extra.push("--issues", `${c.pullDir}/issues.json`);
    } else
      issuesNote =
        " Issues not read: " +
        (g.stderr || g.stdout).trim().split("\n")[0]!.slice(0, 120) +
        ".";
  }
  const r = await change($, c, ["import", c.cfgPath, "--write", ...extra]);
  if (r.exitCode !== 0)
    throw new Error((r.stderr || r.stdout).trim().slice(0, 200));
  if (!/the feature map's data changed/.test(r.stdout)) return null;
  return r.stdout
    .split("\n")
    .map((l: string) => l.trim())
    .filter((l: string) => l && !/^the feature map's data changed/.test(l));
}
