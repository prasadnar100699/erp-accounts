// src/modules/auth/clients/user-service.client.ts
import {
  Injectable,
  UnauthorizedException,
  ServiceUnavailableException,
  BadGatewayException,
} from '@nestjs/common';
import axios from 'axios';
import { ConfigService } from '@nestjs/config';

@Injectable()
export class UserServiceClient {
  private readonly baseUrl: string;

  constructor(private readonly configService: ConfigService) {
    const rawUrl = this.configService.get<string>('USER_SERVICE_URL');
    if (!rawUrl) {
      throw new Error('USER_SERVICE_URL is not configured');
    }
    this.baseUrl = rawUrl.replace(/\/+$/, '');
  }

  async signin(
    username: string,
    password: string,
    otp: number = 0,
  ): Promise<any> {
    const url = `${this.baseUrl}/signin`;

    try {
      const response = await axios.post(
        url,
        { username, password, otp },
        { timeout: 15000 },
      );

      return response.data;
    } catch (error: any) {
      const status = error.response?.status;

      if (status === 401) {
        throw new UnauthorizedException('Invalid username or password');
      }

      if (status === 404) {
        throw new BadGatewayException('Authentication service endpoint not found');
      }

      if (
        error.code?.includes('ECONN') ||
        error.code === 'ETIMEDOUT' ||
        error.code === 'ERR_INVALID_URL'
      ) {
        throw new ServiceUnavailableException('Authentication service unavailable');
      }

      // Log only in development
      if (process.env.NODE_ENV !== 'production') {
        console.error('UserServiceClient Error:', {
          url,
          status,
          data: error.response?.data,
          message: error.message,
        });
      }

      throw new BadGatewayException('Failed to communicate with authentication service');
    }
  }
}