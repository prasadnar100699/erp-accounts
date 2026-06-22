// src/modules/auth/dto/jwt-response.dto.ts
export class JwtResponseDto {
  accessToken: string;
  tokenType?: string;        // ← Added
  id?: number;
  username?: string;
  email?: string;
  roles?: string[];
  expiresIn?: number;
  // Add any other fields returned by Java service
}