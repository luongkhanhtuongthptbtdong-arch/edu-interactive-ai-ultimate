import { createHash, randomBytes } from 'node:crypto';
import { SignJWT, jwtVerify } from 'jose';
import type { UserRole } from '@edu/shared';

export interface AccessClaims {
  sub: string;
  role: UserRole;
}

export class TokenService {
  private readonly key: Uint8Array;
  constructor(secret: string, private accessTtlMin: number, private refreshTtlDays: number) {
    this.key = new TextEncoder().encode(secret);
  }
  async signAccess(claims: AccessClaims) {
    const expiresAt = new Date(Date.now() + this.accessTtlMin * 60_000);
    const token = await new SignJWT({ role: claims.role })
      .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
      .setSubject(claims.sub)
      .setIssuedAt()
      .setIssuer('edu-interactive')
      .setAudience('edu-interactive-api')
      .setExpirationTime(Math.floor(expiresAt.getTime() / 1000))
      .sign(this.key);
    return { token, expiresAt };
  }
  async verifyAccess(token: string): Promise<AccessClaims> {
    const { payload } = await jwtVerify(token, this.key, {
      issuer: 'edu-interactive',
      audience: 'edu-interactive-api',
      algorithms: ['HS256'],
    });
    const role = payload.role;
    if (typeof payload.sub !== 'string' || (role !== 'teacher' && role !== 'super_admin')) throw new Error('bad claims');
    return { sub: payload.sub, role };
  }
  newRefreshToken() {
    const token = randomBytes(32).toString('base64url');
    return { token, hash: hashToken(token), expiresAt: new Date(Date.now() + this.refreshTtlDays * 86_400_000) };
  }
}

export const hashToken = (t: string) => createHash('sha256').update(t).digest('hex');
