import { Body, Controller, Get, HttpCode, Param, Patch, Post, Req, Res, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { Request, Response } from 'express';
import { AuthService, SessionAdmin } from './auth.service';
import { AdminGuard, CurrentAdmin, SESSION_COOKIE, SuperAdminOnly } from './admin.guard';
import { CreateAdminDto, LoginDto } from './auth.dto';

const cookieOpts = { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'strict' as const, path: '/api' };

@Controller('auth')
export class AuthController {
  constructor(private auth: AuthService) {}

  @Post('login') @HttpCode(200)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  async login(@Body() dto: LoginDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const r = await this.auth.login(dto.username, dto.password, req.ip, req.headers['user-agent']);
    res.cookie(SESSION_COOKIE, r.token, { ...cookieOpts, expires: r.expiresAt });
    return r.admin;
  }

  @Post('logout') @HttpCode(204) @UseGuards(AdminGuard)
  async logout(@CurrentAdmin() admin: SessionAdmin, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    await this.auth.logout(req.cookies[SESSION_COOKIE], admin.id, req.ip);
    res.clearCookie(SESSION_COOKIE, cookieOpts);
  }

  @Get('me') @UseGuards(AdminGuard)
  me(@CurrentAdmin() admin: SessionAdmin) { return admin; }
}

@Controller('admins')
@UseGuards(AdminGuard)
export class AdminsController {
  constructor(private auth: AuthService) {}

  @Get()
  list() { return this.auth.listAdmins(); }

  @Post() @SuperAdminOnly()
  create(@Body() dto: CreateAdminDto, @CurrentAdmin() admin: SessionAdmin, @Req() req: Request) {
    return this.auth.createAdmin(dto, admin.id, req.ip);
  }

  @Patch(':id/deactivate') @HttpCode(204) @SuperAdminOnly()
  deactivate(@Param('id') id: string, @CurrentAdmin() admin: SessionAdmin, @Req() req: Request) {
    return this.auth.deactivateAdmin(id, admin.id, req.ip);
  }
}
