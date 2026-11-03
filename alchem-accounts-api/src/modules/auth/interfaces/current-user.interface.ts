// src/modules/auth/interfaces/current-user.interface.ts

/** Shape attached to `request.user` by JwtAuthGuard. */
export interface AuthenticatedUser {
  /** user_key. null if the token carries no numeric id claim. */
  id: number | null;
  username: string | null;
  email: string | null;
  roles: string[];
  /** Epoch seconds. */
  issuedAt: number | null;
  /** Epoch seconds. */
  expiresAt: number;
}