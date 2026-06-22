// src/modules/auth/services/auth.service.ts
import { Injectable } from '@nestjs/common';
import { UserServiceClient } from '../clients/user-service.client';
import { LoginDto } from '../dto/login.dto';
import { JwtResponseDto } from '../dto/jwt-response.dto';

@Injectable()
export class AuthService {
  constructor(private readonly userServiceClient: UserServiceClient) {}

  async signin(dto: LoginDto): Promise<JwtResponseDto> {
    const raw = await this.userServiceClient.signin(
      dto.username,
      dto.password,
      dto.otp ?? 0,
    );

    return {
      accessToken: raw.accessToken || raw.token,
      tokenType: raw.tokenType || raw.type || 'Bearer',
      id: raw.id,
      username: raw.username,
      email: raw.email,
      roles: raw.roles || [],
      expiresIn: raw.expiresIn,
    };
  }
}