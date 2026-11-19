import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";

const KEY_LENGTH = 64;
const SCRYPT_OPTIONS = { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };

function deriveKey(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, KEY_LENGTH, SCRYPT_OPTIONS, (error, key) => {
      if (error) reject(error);
      else resolve(key);
    });
  });
}

export function tokenHash(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await deriveKey(password, salt);
  return [salt.toString("hex"), key.toString("hex")].join(":");
}

export async function verifyPassword(password: string, stored?: string): Promise<boolean> {
  const [saltHex, keyHex] = stored?.split(":") ?? [];
  const salt = saltHex ? Buffer.from(saltHex, "hex") : Buffer.alloc(16);
  const expected = keyHex ? Buffer.from(keyHex, "hex") : Buffer.alloc(KEY_LENGTH);
  const actual = await deriveKey(password, salt);
  return expected.length === KEY_LENGTH && timingSafeEqual(actual, expected) && Boolean(stored);
}
