import { Injectable, Logger } from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import { PrismaService } from '../prisma/prisma.service';

const LEVELS = [{ hours: 2, type: 'payment.overdue_2h' }, { hours: 12, type: 'payment.overdue_12h' }];

/** Rappelle aux admins les preuves non traitées après 2 h puis 12 h (une seule fois par palier). */
@Injectable()
export class PaymentsScheduler {
  private log = new Logger('PaymentsScheduler');
  constructor(private prisma: PrismaService) {}

  @Interval(5 * 60_000)
  async remind() {
    try {
      for (const { hours, type } of LEVELS) {
        const late = await this.prisma.payment.findMany({
          where: { status: 'SUBMITTED', createdAt: { lt: new Date(Date.now() - hours * 3_600_000) }, order: { notifications: { none: { type } } } },
          select: { orderId: true, order: { select: { code: true } } }, take: 200,
        });
        for (const p of late) {
          await this.prisma.notification.create({ data: { audience: 'ADMIN', orderId: p.orderId, type, title: `Preuve en attente depuis ${hours} h`, body: `${p.order.code} attend une décision. Les billets restent bloqués.` } });
        }
      }
    } catch (e) {
      this.log.error('Échec des rappels de paiement', e as Error);
    }
  }
}
