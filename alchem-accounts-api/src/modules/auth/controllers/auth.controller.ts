// src/modules/auth/controllers/auth.controller.ts
import { Controller, Post, Get, Body, Param, ParseIntPipe } from '@nestjs/common';
import { AuthService } from '../services/auth.service';
import { LoginDto } from '../dto/login.dto';
import { JwtResponseDto } from '../dto/jwt-response.dto';
import { ApiTags, ApiOperation, ApiResponse } from '@nestjs/swagger';

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('signin')
  @ApiOperation({ summary: 'User Login' })
  @ApiResponse({ status: 201, type: JwtResponseDto })
  @ApiResponse({ status: 401, description: 'Invalid credentials' })
  async signin(@Body() dto: LoginDto): Promise<JwtResponseDto> {
    return this.authService.signin(dto);
  }

  @Get('user-profile/:userId')
  @ApiOperation({ summary: 'Get full name + department for a user, by user_key' })
  async getUserProfile(@Param('userId', ParseIntPipe) userId: number) {
    return this.authService.getUserProfile(userId);
  }
}