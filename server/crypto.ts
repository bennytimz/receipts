// Token encryption (AES-256-GCM) and signed values for cookies (HMAC-SHA256).
import crypto from 'node:crypto';

function key(name: 'TOKEN_KEY' | 'SESSION_SECRET'): Buffer {
  const raw = process.env[name];
  if (!raw) throw new Error(`${name} is not set`);
  const buf = Buffer.from(raw, 'base64url');
  if (buf.length < 32) throw new Error(`${name} must be at least 32 bytes of base64url`);
  return buf.subarray(0, 32);
}

/** Encrypts a secret. Output: base64url(iv[12] | tag[16] | ciphertext). */
export function encrypt(plain: string, k: Buffer = key('TOKEN_KEY')): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', k, iv);
  const ct = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), ct]).toString('base64url');
}

export function decrypt(sealed: string, k: Buffer = key('TOKEN_KEY')): string {
  const buf = Buffer.from(sealed, 'base64url');
  if (buf.length < 29) throw new Error('sealed value is too short');
  const decipher = crypto.createDecipheriv('aes-256-gcm', k, buf.subarray(0, 12));
  decipher.setAuthTag(buf.subarray(12, 28));
  return Buffer.concat([decipher.update(buf.subarray(28)), decipher.final()]).toString('utf8');
}

/** `payload.signature`, where payload is base64url JSON. */
export function sign(value: unknown, k: Buffer = key('SESSION_SECRET')): string {
  const payload = Buffer.from(JSON.stringify(value)).toString('base64url');
  const mac = crypto.createHmac('sha256', k).update(payload).digest('base64url');
  return `${payload}.${mac}`;
}

export function unsign<T>(signed: string | undefined, k: Buffer = key('SESSION_SECRET')): T | null {
  if (!signed) return null;
  const [payload, mac] = signed.split('.');
  if (!payload || !mac) return null;
  const expected = crypto.createHmac('sha256', k).update(payload).digest();
  const given = Buffer.from(mac, 'base64url');
  if (given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) return null;
  try {
    return JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as T;
  } catch {
    return null;
  }
}

export const randomToken = (bytes = 32) => crypto.randomBytes(bytes).toString('base64url');

export function pkceChallenge(verifier: string): string {
  return crypto.createHash('sha256').update(verifier).digest('base64url');
}
