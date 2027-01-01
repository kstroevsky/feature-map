/** Codes the page already understands from the Artifact's database. */
export type RefusalCode =
  | "invalid_argument"
  | "revoked"
  | "quota_exceeded"
  | "unavailable";

/** A request the server turns down, with a reason that is safe to show. */
export class Refusal extends Error {
  constructor(
    readonly code: RefusalCode,
    message: string,
  ) {
    super(message);
    this.name = "Refusal";
  }
}
