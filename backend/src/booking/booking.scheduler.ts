import { Injectable, Logger } from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import { OrderStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { BookingService } from './booking.service';

/** Expire les réservations non payées. Une commande avec preuve envoyée (PENDING_VERIFICATION) n'est jamais touchée. */
@Injectable()
export class BookingScheduler {
  private log = new Logger('BookingScheduler');
  constructor(private prisma: PrismaService, private booking: BookingService) {}

  @Interval(15_000)
  async expire() {
    try {
      const due = await this.prisma.order.findMany({ where: { status: OrderStatus.RESERVED, reservedUntil: { lt: new Date() } }, select: { id: true }, take: 500 });
      for (const { id } of due) {
        await this.prisma.$transaction(async (tx) => {
          const res = await tx.order.updateMany({ where: { id, status: OrderStatus.RESERVED }, data: { status: OrderStatus.EXPIRED } });
          if (res.count) await this.booking.releaseTickets(tx, id); // sinon : preuve arrivée entre-temps
        });
      }
      if (due.length) this.log.log(`${due.length} réservation(s) expirée(s)`);
    } catch (e) {
      this.log.error('Échec de l’expiration des réservations', e as Error);
    }
  }
}
