// src/modules/auth/interfaces/current-user.interface.ts

/** Shape attached to `request.user` by JwtAuthGuard. */
export interface AuthenticatedUser {
  /** Numeric ID normalized from the token's identity claims. */
  id: number | null;
  /** Explicit users.user_key claim; null when identity must be resolved by username/email. */
  user_key: number | null;
  username: string | null;
  email: string | null;
  roles: string[];
  /** Epoch seconds. */
  issuedAt: number | null;
  /** Epoch seconds. */
  expiresAt: number;
}