import { describe, expect, it } from 'vitest';
import { decrypt, encrypt, pkceChallenge, sign, unsign } from '../server/crypto.ts';

describe('token encryption', () => {
  it('round-trips', () => expect(decrypt(encrypt('gho_secret'))).toBe('gho_secret'));
  it('never stores the plain token', () => expect(encrypt('gho_secret')).not.toContain('gho_secret'));
  it('uses a fresh IV every time', () => expect(encrypt('x')).not.toBe(encrypt('x')));
  it('rejects tampering', () => {
    const sealed = Buffer.from(encrypt('gho_secret'), 'base64url');
    sealed[sealed.length - 1]! ^= 1;
    expect(() => decrypt(sealed.toString('base64url'))).toThrow();
  });
  it('rejects the wrong key', () => {
    expect(() => decrypt(encrypt('x'), Buffer.alloc(32, 9))).toThrow();
  });
});

describe('signed cookies', () => {
  it('round-trips', () => expect(unsign(sign({ uid: 1 }))).toEqual({ uid: 1 }));
  it('rejects a forged payload', () => {
    const [, mac] = sign({ uid: 1 }).split('.');
    const forged = `${Buffer.from(JSON.stringify({ uid: 2 })).toString('base64url')}.${mac}`;
    expect(unsign(forged)).toBeNull();
  });
  it('rejects junk', () => expect(unsign('nope')).toBeNull());
  it('computes the RFC 7636 PKCE challenge', () =>
    expect(pkceChallenge('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk')).toBe(
      'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM',
    ));
});
