// What the drawer says about the code behind an answer: read here, carried over from other code, or to check again.
import type { AppCheckEntry } from "./project-data";

const WHY: Record<string, string> = {
  around: "The line is still there, but the code around it changed.",
  unprinted: "The place it points to cannot be compared.",
  gone: "The cited line is gone.",
  file: "The cited file changed or is gone.",
  stronger: "The app check now finds it in the code.",
  uncited: "It cites no code, and it was read elsewhere.",
  disagree: "Two answers disagree about this code.",
};

/** Nothing for an answer that does not record its code, or has no commit to name. */
export function answerStanding(v: AppCheckEntry["v"]): string | null {
  if (v?.st === "here")
    return "Nothing has changed in the cited code since someone looked.";
  return v?.st === "carried" && v.c
    ? `Read at ${v.c}, on other code; the cited code is the same here.`
    : null;
}

/** An answer that no longer holds. `labelOf` words its state as the drawer words that state anywhere else. */
export function earlierAnswer(
  e: AppCheckEntry["e"],
  labelOf: (state: string) => string,
): { label: string; by: string; note: string; why: string } | null {
  if (!e) return null;
  return {
    label: labelOf(e.s || ""),
    by: [e.by, e.at].filter(Boolean).join(" · "),
    note: e.n || "",
    why: WHY[e.w || ""] || "",
  };
}
