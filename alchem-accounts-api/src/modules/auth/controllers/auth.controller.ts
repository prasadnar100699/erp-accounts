// src/modules/auth/controllers/auth.controller.ts
import { Controller, Post, Get, Body, Param, ParseIntPipe } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiBearerAuth } from '@nestjs/swagger';
import { AuthService } from '../services/auth.service';
import { LoginDto } from '../dto/login.dto';
import { JwtResponseDto } from '../dto/jwt-response.dto';
import { Public } from '../../../common/decorators/public.decorator';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../interfaces/current-user.interface';

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Public()
  @Post('signin')
  @ApiOperation({ summary: 'User Login' })
  @ApiResponse({ status: 201, type: JwtResponseDto })
  @ApiResponse({ status: 401, description: 'Invalid credentials' })
  async signin(@Body() dto: LoginDto): Promise<JwtResponseDto> {
    return this.authService.signin(dto);
  }

  /** Lets the frontend confirm the session is still valid. */
  @ApiBearerAuth()
  @Get('me')
  @ApiOperation({ summary: 'Validate token and return the current user' })
  me(@CurrentUser() user: AuthenticatedUser) {
    return {
      ...user,
      secondsRemaining: Math.max(0, user.expiresAt - Math.floor(Date.now() / 1000)),
    };
  }

  @ApiBearerAuth()
  @Get('user-profile/:userId')
  @ApiOperation({ summary: 'Get full name + department for a user, by user_key' })
  async getUserProfile(@Param('userId', ParseIntPipe) userId: number) {
    return this.authService.getUserProfile(userId);
  }
}