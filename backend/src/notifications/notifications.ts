import { Body, Controller, Get, HttpCode, Injectable, Logger, Module, Param, Post, Query, UseGuards } from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import { Throttle } from '@nestjs/throttler';
import { AdminGuard, CurrentAdmin } from '../auth/admin.guard';
import { AuthModule } from '../auth/auth.module';
import { SessionAdmin } from '../auth/auth.service';
import { BookingModule } from '../booking/booking.module';
import { BookingService } from '../booking/booking.service';
import { OrderAccessDto } from '../booking/booking.dto';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class NotificationsService {
  private log = new Logger('Notifications');
  constructor(private prisma: PrismaService, private booking: BookingService) {}

  async forParticipant(dto: OrderAccessDto) {
    const o = await this.booking.findForParticipant(dto);
    return this.prisma.notification.findMany({
      where: { audience: 'PARTICIPANT', participantId: o.participantId },
      orderBy: { createdAt: 'desc' }, take: 100, select: { id: true, type: true, title: true, body: true, readAt: true, createdAt: true },
    });
  }

  async markParticipantRead(dto: OrderAccessDto) {
    const o = await this.booking.findForParticipant(dto);
    await this.prisma.notification.updateMany({ where: { participantId: o.participantId, readAt: null }, data: { readAt: new Date() } });
  }

  // Notifications admin partagées (adminId null) ou personnelles. « Lu » = traité par l'équipe.
  forAdmin(adminId: string, unreadOnly: boolean) {
    return this.prisma.notification.findMany({
      where: { audience: 'ADMIN', OR: [{ adminId: null }, { adminId }], ...(unreadOnly && { readAt: null }) },
      orderBy: { createdAt: 'desc' }, take: 200, include: { order: { select: { code: true } } },
    });
  }

  markAdminRead(adminId: string, id?: string) {
    return this.prisma.notification.updateMany({ where: { audience: 'ADMIN', OR: [{ adminId: null }, { adminId }], readAt: null, ...(id && { id }) }, data: { readAt: new Date() } });
  }

  /** Alertes de vente (50 %, 90 %) et rappel 24 h avant la fin des ventes. Chaque alerte n'est créée qu'une fois. */
  @Interval(10 * 60_000)
  async alerts() {
    try {
      const live = await this.prisma.raffle.findMany({ where: { status: { in: ['OPEN', 'SOLD_OUT'] } }, select: { id: true, name: true, ticketCount: true, endsAt: true } });
      for (const r of live) {
        const sold = await this.prisma.ticket.count({ where: { raffleId: r.id, status: 'SOLD' } });
        for (const pct of [50, 90]) {
          const type = `sales.${pct}:${r.id}`;
          if (sold / r.ticketCount >= pct / 100 && !(await this.prisma.notification.findFirst({ where: { type } }))) {
            await this.prisma.notification.create({ data: { audience: 'ADMIN', type, title: `${pct} % des billets vendus`, body: `« ${r.name} » : ${sold}/${r.ticketCount} billets confirmés.` } });
          }
        }
        if (r.endsAt && r.endsAt.getTime() - Date.now() < 86_400_000) {
          const orders = await this.prisma.order.findMany({
            where: { raffleId: r.id, status: 'CONFIRMED', notifications: { none: { type: 'draw.reminder' } } }, select: { id: true, participantId: true },
          });
          if (orders.length) await this.prisma.notification.createMany({ data: orders.map((o) => ({
            audience: 'PARTICIPANT' as const, participantId: o.participantId, orderId: o.id, type: 'draw.reminder',
            title: 'Le tirage approche', body: `Les ventes de « ${r.name} » se terminent bientôt. Gardez vos billets à portée de main !` })) });
        }
      }
    } catch (e) {
      this.log.error('Échec des alertes', e as Error);
    }
  }
}

@Controller()
export class NotificationsController {
  constructor(private s: NotificationsService) {}

  @Post('orders/notifications') @HttpCode(200) @Throttle({ default: { limit: 20, ttl: 60_000 } })
  mine(@Body() d: OrderAccessDto) { return this.s.forParticipant(d); }

  @Post('orders/notifications/read') @HttpCode(204) @Throttle({ default: { limit: 20, ttl: 60_000 } })
  async readMine(@Body() d: OrderAccessDto) { await this.s.markParticipantRead(d); }

  @Get('admin/notifications') @UseGuards(AdminGuard)
  admin(@CurrentAdmin() a: SessionAdmin, @Query('unread') unread?: string) { return this.s.forAdmin(a.id, unread === '1'); }

  @Post('admin/notifications/read-all') @HttpCode(204) @UseGuards(AdminGuard)
  async readAll(@CurrentAdmin() a: SessionAdmin) { await this.s.markAdminRead(a.id); }

  @Post('admin/notifications/:id/read') @HttpCode(204) @UseGuards(AdminGuard)
  async readOne(@Param('id') id: string, @CurrentAdmin() a: SessionAdmin) { await this.s.markAdminRead(a.id, id); }
}

@Module({ imports: [AuthModule, BookingModule], controllers: [NotificationsController], providers: [NotificationsService] })
export class NotificationsModule {}
