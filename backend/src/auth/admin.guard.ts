import { CanActivate, ExecutionContext, ForbiddenException, Injectable, SetMetadata, UnauthorizedException, createParamDecorator } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthService } from './auth.service';

export const SESSION_COOKIE = 'tmb_admin';
const SUPER_KEY = 'superAdminOnly';
export const SuperAdminOnly = () => SetMetadata(SUPER_KEY, true);
export const CurrentAdmin = createParamDecorator((_: unknown, ctx: ExecutionContext) => ctx.switchToHttp().getRequest().admin);

@Injectable()
export class AdminGuard implements CanActivate {
  constructor(private auth: AuthService, private reflector: Reflector) {}

  async canActivate(ctx: ExecutionContext) {
    const req = ctx.switchToHttp().getRequest();
    const token = req.cookies?.[SESSION_COOKIE];
    const admin = token ? await this.auth.validateSession(token) : null;
    if (!admin) throw new UnauthorizedException('Session expirée, reconnectez-vous');
    if (this.reflector.get<boolean>(SUPER_KEY, ctx.getHandler()) && !admin.isSuperAdmin) {
      throw new ForbiddenException('Réservé au super-administrateur');
    }
    req.admin = admin;
    return true;
  }
}
