import crypto from "node:crypto";

/**
 * OWASP-aligned Argon2id parameters tuned for both security and single-process
 * ARM64 smartphone hosting (Realme GT Neo 3 / 12 GB RAM):
 * - Variant: Argon2id v1.3 (`v=19`, RFC 9106)
 * - Memory cost: 19,456 KiB (19 MiB)
 * - Time cost (passes): 2 iterations
 * - Parallelism: 1 lane
 * - Salt length: 16 random bytes (128 bits)
 * - Derived tag length: 32 bytes (256 bits)
 */
export interface Argon2idParams {
  memoryKiB: number;
  passes: number;
  parallelism: number;
  saltBytes: number;
  tagLength: number;
}

export const DEFAULT_ARGON2ID_PARAMS: Readonly<Argon2idParams> = Object.freeze({
  memoryKiB: 19_456,
  passes: 2,
  parallelism: 1,
  saltBytes: 16,
  tagLength: 32,
});

/** Strict safety bounds applied when parsing stored PHC hashes to block parameter DoS. */
const MIN_MEMORY_KIB = 8;
const MAX_MEMORY_KIB = 262_144; // 256 MiB upper ceiling
const MIN_PASSES = 1;
const MAX_PASSES = 16;
const MIN_PARALLELISM = 1;
const MAX_PARALLELISM = 16;
const MIN_SALT_BYTES = 16;
const MAX_SALT_BYTES = 64;
const MIN_TAG_BYTES = 16;
const MAX_TAG_BYTES = 64;

/** Maximum accepted UTF-8 password byte length to prevent memory/CPU abuse. */
export const MAX_PASSWORD_BYTES = 1024;
/** Minimum password length enforced when creating the OWNER account. */
export const MIN_OWNER_PASSWORD_LENGTH = 12;

/**
 * Precomputed synthetic PHC hash matching DEFAULT_ARGON2ID_PARAMS (`m=19456,t=2,p=1`).
 * Used exclusively by `runDummyPasswordVerification()` so even the very first unknown-email
 * login after startup executes 1x Argon2id (eliminating cold-start 2x timing leaks and
 * avoiding lazy rejected-promise caching).
 */
const SYNTHETIC_DUMMY_PHC_HASH =
  "$argon2id$v=19$m=19456,t=2,p=1$ABEiM0RVZneImaq7zN3u/w$yfRFxuYmnHzh2J9LeACUj+qNgjJfsRVxq5vjVJ2IRIo";

function isWithinSafeArgon2idBounds(params: {
  memoryKiB: number;
  passes: number;
  parallelism: number;
  saltBytes: number;
  tagLength: number;
}): boolean {
  return (
    Number.isSafeInteger(params.parallelism) &&
    params.parallelism >= MIN_PARALLELISM &&
    params.parallelism <= MAX_PARALLELISM &&
    Number.isSafeInteger(params.passes) &&
    params.passes >= MIN_PASSES &&
    params.passes <= MAX_PASSES &&
    Number.isSafeInteger(params.memoryKiB) &&
    params.memoryKiB >= Math.max(MIN_MEMORY_KIB, 8 * params.parallelism) &&
    params.memoryKiB <= MAX_MEMORY_KIB &&
    Number.isSafeInteger(params.saltBytes) &&
    params.saltBytes >= MIN_SALT_BYTES &&
    params.saltBytes <= MAX_SALT_BYTES &&
    Number.isSafeInteger(params.tagLength) &&
    params.tagLength >= MIN_TAG_BYTES &&
    params.tagLength <= MAX_TAG_BYTES
  );
}

/**
 * Ensures Node.js >= 24.7.0 exposes `crypto.argon2` (backed by OpenSSL >= 3.2.0).
 */
function assertArgon2FunctionAvailable(): void {
  if (typeof crypto.argon2 !== "function") {
    throw new Error(
      "Node.js runtime does not expose crypto.argon2 (requires Node.js >= 24.7.0 linked against OpenSSL >= 3.2.0)"
    );
  }
}

function encodeBase64NoPad(buf: Buffer): string {
  return buf.toString("base64").replace(/=+$/u, "");
}

function decodeBase64NoPad(value: string): Buffer | null {
  if (!/^[A-Za-z0-9+/]+$/u.test(value)) {
    return null;
  }
  const remainder = value.length % 4;
  if (remainder === 1) {
    return null;
  }
  const padded = remainder === 0 ? value : value + "=".repeat(4 - remainder);
  const decoded = Buffer.from(padded, "base64");
  if (encodeBase64NoPad(decoded) !== value) {
    return null;
  }
  return decoded;
}

function deriveArgon2idKey(
  passwordBuf: Buffer,
  salt: Buffer,
  params: { memoryKiB: number; passes: number; parallelism: number; tagLength: number }
): Promise<Buffer> {
  assertArgon2FunctionAvailable();
  return new Promise((resolve, reject) => {
    crypto.argon2(
      "argon2id",
      {
        message: passwordBuf,
        nonce: salt,
        memory: params.memoryKiB,
        passes: params.passes,
        parallelism: params.parallelism,
        tagLength: params.tagLength,
      },
      (err, derivedKey) => {
        if (err) {
          reject(err);
          return;
        }
        resolve(derivedKey);
      }
    );
  });
}

let argon2idSelfCheckPassed = false;

/**
 * Verifies once at application startup that the linked OpenSSL build actually executes
 * Argon2id (catching `ERR_CRYPTO_ARGON2_NOT_SUPPORTED` immediately on boot).
 */
export async function assertArgon2idSupported(): Promise<void> {
  if (argon2idSelfCheckPassed) {
    return;
  }
  await deriveArgon2idKey(Buffer.from("self-check", "utf8"), Buffer.alloc(16, 1), {
    memoryKiB: 32,
    passes: 1,
    parallelism: 1,
    tagLength: 16,
  });
  argon2idSelfCheckPassed = true;
}

function assertValidPasswordInput(password: string): Buffer {
  if (typeof password !== "string" || password.length === 0) {
    throw new Error("Password must be a non-empty string");
  }
  const passwordBuf = Buffer.from(password, "utf8");
  if (passwordBuf.byteLength > MAX_PASSWORD_BYTES) {
    throw new Error(`Password exceeds maximum length of ${MAX_PASSWORD_BYTES} bytes`);
  }
  return passwordBuf;
}

/**
 * Hashes a plaintext password with Argon2id on Node's libuv worker pool and returns
 * a standard RFC 9106 PHC string (`$argon2id$v=19$m=...,t=...,p=...$<salt>$<hash>`).
 */
export async function hashPassword(password: string): Promise<string> {
  const passwordBuf = assertValidPasswordInput(password);
  const params = DEFAULT_ARGON2ID_PARAMS;

  const salt = crypto.randomBytes(params.saltBytes);
  const derived = await deriveArgon2idKey(passwordBuf, salt, params);

  return `$argon2id$v=19$m=${params.memoryKiB},t=${params.passes},p=${params.parallelism}$${encodeBase64NoPad(salt)}$${encodeBase64NoPad(derived)}`;
}

interface ParsedPhcHash {
  memoryKiB: number;
  passes: number;
  parallelism: number;
  salt: Buffer;
  hash: Buffer;
}

/**
 * Strictly parses a PHC-encoded Argon2id v19 hash string and validates safe bounds.
 */
export function parseArgon2idHash(storedHash: string): ParsedPhcHash | null {
  if (typeof storedHash !== "string" || storedHash.length > 512) {
    return null;
  }

  const parts = storedHash.split("$");
  if (parts.length !== 6 || parts[0] !== "" || parts[1] !== "argon2id" || parts[2] !== "v=19") {
    return null;
  }

  const paramMatch = /^m=(\d+),t=(\d+),p=(\d+)$/u.exec(parts[3] ?? "");
  if (!paramMatch) {
    return null;
  }

  const memoryKiB = Number(paramMatch[1]);
  const passes = Number(paramMatch[2]);
  const parallelism = Number(paramMatch[3]);

  const salt = decodeBase64NoPad(parts[4] ?? "");
  const hash = decodeBase64NoPad(parts[5] ?? "");
  if (!salt || !hash) {
    return null;
  }

  if (
    !isWithinSafeArgon2idBounds({
      memoryKiB,
      passes,
      parallelism,
      saltBytes: salt.byteLength,
      tagLength: hash.byteLength,
    })
  ) {
    return null;
  }

  return { memoryKiB, passes, parallelism, salt, hash };
}

/**
 * Verifies a plaintext password against a stored PHC Argon2id hash using constant-time comparison.
 * Malformed hashes or invalid inputs return `false`; runtime crypto/OpenSSL errors propagate so
 * infrastructure failures are never masked as wrong-password lockouts.
 */
export async function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  if (typeof password !== "string" || password.length === 0) {
    return false;
  }
  const passwordBuf = Buffer.from(password, "utf8");
  if (passwordBuf.byteLength > MAX_PASSWORD_BYTES) {
    return false;
  }

  const parsed = parseArgon2idHash(storedHash);
  if (!parsed) {
    return false;
  }

  const derived = await deriveArgon2idKey(passwordBuf, parsed.salt, {
    memoryKiB: parsed.memoryKiB,
    passes: parsed.passes,
    parallelism: parsed.parallelism,
    tagLength: parsed.hash.byteLength,
  });

  if (derived.byteLength !== parsed.hash.byteLength) {
    return false;
  }

  return crypto.timingSafeEqual(derived, parsed.hash);
}

/**
 * Runs a single Argon2id verification against a precomputed synthetic PHC hash so failed
 * logins for unknown or inactive accounts spend comparable CPU/time even on cold start.
 */
export async function runDummyPasswordVerification(password: string): Promise<void> {
  await verifyPassword(password, SYNTHETIC_DUMMY_PHC_HASH);
}
