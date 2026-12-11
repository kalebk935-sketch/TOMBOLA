import { ConflictException, ForbiddenException, HttpException, Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import * as argon2 from 'argon2';
import { createHash, randomBytes } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { CreateAdminDto } from './auth.dto';

const MAX_FAILS = 5;
const LOCK_MINUTES = 15;
const SESSION_HOURS = 12;
const PUBLIC = { id: true, username: true, displayName: true, isSuperAdmin: true, isActive: true, lastLoginAt: true } as const;

export type SessionAdmin = { id: string; username: string; displayName: string; isSuperAdmin: boolean };
const sha256 = (v: string) => createHash('sha256').update(v).digest('hex');

@Injectable()
export class AuthService {
  private dummyHash = argon2.hash('valeur-factice-anti-timing');
  constructor(private prisma: PrismaService, private audit: AuditService) {}

  async login(username: string, password: string, ip?: string, userAgent?: string) {
    const fail = new UnauthorizedException('Identifiant ou mot de passe incorrect');
    const admin = await this.prisma.admin.findUnique({ where: { username: username.toLowerCase() } });

    if (!admin || !admin.isActive) {
      await argon2.verify(await this.dummyHash, password); // même durée de réponse
      throw fail;
    }
    if (admin.lockedUntil && admin.lockedUntil > new Date()) {
      throw new HttpException('Trop de tentatives. Réessayez dans quelques minutes.', 429);
    }
    if (!(await argon2.verify(admin.passwordHash, password))) {
      const fails = admin.failedLogins + 1;
      const lock = fails >= MAX_FAILS;
      await this.prisma.admin.update({
        where: { id: admin.id },
        data: { failedLogins: lock ? 0 : fails, lockedUntil: lock ? new Date(Date.now() + LOCK_MINUTES * 60_000) : null },
      });
      await this.audit.log({ adminId: admin.id, action: lock ? 'auth.locked' : 'auth.login_failed', entityType: 'Admin', entityId: admin.id, ip });
      throw fail;
    }

    const token = randomBytes(32).toString('base64url');
    const expiresAt = new Date(Date.now() + SESSION_HOURS * 3_600_000);
    await this.prisma.$transaction(async (tx) => {
      await tx.admin.update({ where: { id: admin.id }, data: { failedLogins: 0, lockedUntil: null, lastLoginAt: new Date() } });
      await tx.adminSession.create({ data: { adminId: admin.id, tokenHash: sha256(token), expiresAt, ip, userAgent: userAgent?.slice(0, 300) } });
      await this.audit.log({ adminId: admin.id, action: 'auth.login', entityType: 'Admin', entityId: admin.id, ip }, tx);
    });
    const { id, displayName, isSuperAdmin } = admin;
    return { token, expiresAt, admin: { id, username: admin.username, displayName, isSuperAdmin } };
  }

  async validateSession(token: string): Promise<SessionAdmin | null> {
    const s = await this.prisma.adminSession.findUnique({ where: { tokenHash: sha256(token) }, include: { admin: true } });
    if (!s || s.revokedAt || s.expiresAt < new Date() || !s.admin.isActive) return null;
    const { id, username, displayName, isSuperAdmin } = s.admin;
    return { id, username, displayName, isSuperAdmin };
  }

  async logout(token: string, adminId: string, ip?: string) {
    await this.prisma.adminSession.updateMany({ where: { tokenHash: sha256(token), revokedAt: null }, data: { revokedAt: new Date() } });
    await this.audit.log({ adminId, action: 'auth.logout', entityType: 'Admin', entityId: adminId, ip });
  }

  listAdmins() {
    return this.prisma.admin.findMany({ select: PUBLIC, orderBy: { createdAt: 'asc' } });
  }

  async createAdmin(dto: CreateAdminDto, byId: string, ip?: string) {
    const username = dto.username.toLowerCase();
    if (await this.prisma.admin.findUnique({ where: { username } })) throw new ConflictException('Identifiant déjà utilisé');
    const passwordHash = await argon2.hash(dto.password, { type: argon2.argon2id });
    return this.prisma.$transaction(async (tx) => {
      const admin = await tx.admin.create({ data: { username, displayName: dto.displayName, passwordHash }, select: PUBLIC });
      await this.audit.log({ adminId: byId, action: 'admin.create', entityType: 'Admin', entityId: admin.id, details: { username }, ip }, tx);
      return admin;
    });
  }

  async deactivateAdmin(targetId: string, byId: string, ip?: string) {
    if (targetId === byId) throw new ForbiddenException('Impossible de désactiver votre propre compte');
    const target = await this.prisma.admin.findUnique({ where: { id: targetId } });
    if (!target) throw new NotFoundException('Administrateur introuvable');
    await this.prisma.$transaction(async (tx) => {
      await tx.admin.update({ where: { id: targetId }, data: { isActive: false } });
      await tx.adminSession.updateMany({ where: { adminId: targetId, revokedAt: null }, data: { revokedAt: new Date() } });
      await this.audit.log({ adminId: byId, action: 'admin.deactivate', entityType: 'Admin', entityId: targetId, ip }, tx);
    });
  }
}
