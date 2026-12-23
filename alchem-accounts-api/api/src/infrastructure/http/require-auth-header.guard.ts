import { Injectable, CanActivate, ExecutionContext, Logger, UnauthorizedException } from '@nestjs/common';
import type { Request } from 'express';

@Injectable()
export class RequireAuthHeaderGuard implements CanActivate {
  private readonly logger = new Logger(RequireAuthHeaderGuard.name);

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request>();
    const authorization = request.headers['authorization'] as string | undefined;

    if (!authorization) {
      this.logger.warn(
        `[AUTH HEADER MISSING] ${request.method} ${request.originalUrl || request.url}`,
      );
      throw new UnauthorizedException('Authorization header missing');
    }

    return true;
  }
}
