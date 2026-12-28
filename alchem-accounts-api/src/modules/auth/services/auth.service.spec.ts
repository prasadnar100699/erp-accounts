import * as jwt from 'jsonwebtoken';
import { AuthService } from './auth.service';

describe('AuthService.signin', () => {
  it('includes the username as JWT subject for Java User Management compatibility', async () => {
    const signingKey = 'test-signing-key-that-is-long-enough-for-hmac-sha512';
    const configuration: Record<string, string> = {
      JWT_ALGORITHMS: 'HS512',
      JWT_SECRET: signingKey,
      JWT_ISSUER: 'accounts-test',
    };
    const service = new AuthService(
      {
        signin: jest.fn().mockResolvedValue({
          user_key: 42,
          username: 'swift.user',
          roles: [],
          expiresIn: 3600,
        }),
      } as any,
      { query: jest.fn().mockResolvedValue([]) } as any,
      { getCurrentFiscalPeriod: jest.fn().mockResolvedValue(null) } as any,
      { get: jest.fn((key: string) => configuration[key]) } as any,
    );

    const result = await service.signin({
      username: 'swift.user',
      password: 'test-password',
      otp: 0,
    });
    const claims = jwt.verify(result.accessToken, signingKey, {
      algorithms: ['HS512'],
      issuer: 'accounts-test',
    }) as jwt.JwtPayload;

    expect(claims.sub).toBe('swift.user');
    expect(claims.username).toBe('swift.user');
  });
});
