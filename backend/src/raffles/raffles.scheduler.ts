import { Injectable, Logger } from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import { RaffleStatus as S } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';

/** Ouverture et clôture automatiques. Idempotent : sans risque si plusieurs instances tournent. */
@Injectable()
export class RafflesScheduler {
  private log = new Logger('RafflesScheduler');
  constructor(private prisma: PrismaService, private audit: AuditService) {}

  @Interval(30_000)
  async tick() {
    const now = new Date();
    try {
      const toOpen = await this.prisma.raffle.findMany({ where: { status: S.SCHEDULED, startsAt: { lte: now } }, select: { id: true } });
      for (const { id } of toOpen) {
        const r = await this.prisma.raffle.updateMany({ where: { id, status: S.SCHEDULED }, data: { status: S.OPEN } });
        if (r.count) await this.audit.log({ action: 'raffle.auto_open', entityType: 'Raffle', entityId: id });
      }
      const live = [S.OPEN, S.SUSPENDED, S.SOLD_OUT];
      const toClose = await this.prisma.raffle.findMany({ where: { status: { in: live }, endsAt: { lte: now } }, select: { id: true } });
      for (const { id } of toClose) {
        const r = await this.prisma.raffle.updateMany({ where: { id, status: { in: live } }, data: { status: S.CLOSED, closedAt: now } });
        if (r.count) await this.audit.log({ action: 'raffle.auto_close', entityType: 'Raffle', entityId: id });
      }
    } catch (e) {
      this.log.error('Échec du cycle de planification', e as Error);
    }
  }
}
