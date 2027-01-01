import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { Refusal } from "../refusal";

export interface PasswordHash {
  salt: string;
  hash: string;
  cost: number;
}

/** OWASP's setting for scrypt at 32 MB: N=2^15, r=8, p=3. */
export const PASSWORD_COST = 2 ** 15;

/** Each check takes 32 MB and a processor core: a flood of them must not take the server down. */
const AT_ONCE = 16;
let running = 0;

/** Before anything is counted against the person who asks. */
export function checkNotBusy(): void {
  if (running >= AT_ONCE) {
    throw new Refusal("unavailable", "The server is busy. Try again shortly.");
  }
}

function derive(password: string, salt: Buffer, cost: number): Promise<Buffer> {
  checkNotBusy();
  running += 1;
  return new Promise<Buffer>((resolve, reject) => {
    scrypt(
      // The same characters typed on another keyboard can be other code points.
      password.normalize("NFKC"),
      salt,
      32,
      { N: cost, r: 8, p: 3, maxmem: 256 * cost * 8 },
      (error, key) => (error ? reject(error) : resolve(key)),
    );
  }).finally(() => {
    running -= 1;
  });
}

export async function hashPassword(
  password: string,
  cost: number,
): Promise<PasswordHash> {
  const salt = randomBytes(16);
  const hash = await derive(password, salt, cost);
  return {
    salt: salt.toString("base64url"),
    hash: hash.toString("base64url"),
    cost,
  };
}

export async function isPassword(
  password: string,
  saved: PasswordHash,
): Promise<boolean> {
  const salt = Buffer.from(saved.salt, "base64url");
  const hash = await derive(password, salt, saved.cost);
  return timingSafeEqual(hash, Buffer.from(saved.hash, "base64url"));
}

/** Fits no password, and takes as long to check as a real one. */
export const noPassword = (cost: number): PasswordHash => ({
  salt: randomBytes(16).toString("base64url"),
  hash: randomBytes(32).toString("base64url"),
  cost,
});
