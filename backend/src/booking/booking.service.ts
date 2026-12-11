import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { OrderStatus, Prisma, TicketStatus } from '@prisma/client';
import { randomInt } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { normalizeDrcPhone } from '../common/phone';
import { computePrice } from './pricing';
import { OrderAccessDto, ReserveDto } from './booking.dto';

const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // sans 0/O, 1/I/L
const MAX_ACTIVE_RESERVATIONS = 3;

export class TicketsTakenError extends ConflictException {}

@Injectable()
export class BookingService {
  constructor(private prisma: PrismaService) {}

  private newCode() {
    return 'TMB-' + Array.from({ length: 6 }, () => CODE_CHARS[randomInt(CODE_CHARS.length)]).join('');
  }

  private phoneOr400(raw: string) {
    const p = normalizeDrcPhone(raw);
    if (!p) throw new BadRequestException('Numéro de téléphone invalide (format RDC attendu)');
    return p;
  }

  /** Grille publique : seuls les numéros indisponibles sont renvoyés, sans aucune info sur l'acheteur. */
  async grid(slug: string) {
    const r = await this.prisma.raffle.findFirst({ where: { slug, status: { notIn: ['DRAFT', 'ARCHIVED'] } }, select: { id: true, firstNumber: true, ticketCount: true, status: true } });
    if (!r) throw new NotFoundException('Tombola introuvable');
    const taken = await this.prisma.ticket.findMany({ where: { raffleId: r.id, status: { not: TicketStatus.AVAILABLE } }, select: { number: true }, orderBy: { number: 'asc' } });
    return { firstNumber: r.firstNumber, ticketCount: r.ticketCount, status: r.status, taken: taken.map((t) => t.number) };
  }

  async reserve(slug: string, dto: ReserveDto) {
    const phone = this.phoneOr400(dto.phone);
    const numbers = [...new Set(dto.numbers)].sort((a, b) => a - b);
    if (numbers.length !== dto.numbers.length) throw new BadRequestException('Numéros en double dans la sélection');

    const now = new Date();
    const raffle = await this.prisma.raffle.findUnique({ where: { slug }, include: { currencies: true } });
    if (!raffle || raffle.status !== 'OPEN' || (raffle.endsAt && raffle.endsAt <= now)) throw new ConflictException('Les ventes ne sont pas ouvertes pour cette tombola');
    if (numbers.length < raffle.minPerOrder || numbers.length > raffle.maxPerOrder) {
      throw new BadRequestException(`Choisissez entre ${raffle.minPerOrder} et ${raffle.maxPerOrder} billets`);
    }
    const last = raffle.firstNumber + raffle.ticketCount - 1;
    if (numbers.some((n) => n < raffle.firstNumber || n > last)) throw new BadRequestException('Numéro hors de la plage de la tombola');

    const cur = raffle.currencies.find((c) => c.currency === dto.currency && c.enabled);
    if (!cur) throw new BadRequestException('Devise non disponible pour cette tombola');

    let pack = null;
    if (dto.packId) {
      pack = await this.prisma.pricePack.findFirst({ where: { id: dto.packId, raffleId: raffle.id, active: true, currency: dto.currency } });
      if (!pack || (pack.startsAt && pack.startsAt > now) || (pack.endsAt && pack.endsAt <= now)) throw new BadRequestException('Pack indisponible');
      if (pack.quantity !== numbers.length) throw new BadRequestException(`Ce pack contient exactement ${pack.quantity} billets`);
    }
    const promos = pack ? [] : await this.prisma.promotion.findMany({ where: { raffleId: raffle.id, active: true, currency: dto.currency, startsAt: { lte: now }, endsAt: { gt: now } } });
    const price = computePrice(cur.unitPrice, numbers.length, pack, promos);
    const unitShare = price.total.div(numbers.length).toDecimalPlaces(2);
    const reservedUntil = new Date(now.getTime() + raffle.reservationMinutes * 60_000);

    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        return await this.prisma.$transaction(async (tx) => {
          const participant = await tx.participant.upsert({ where: { phone }, create: { phone, fullName: dto.fullName.trim() }, update: { fullName: dto.fullName.trim() } });
          const active = await tx.order.count({ where: { participantId: participant.id, raffleId: raffle.id, status: OrderStatus.RESERVED } });
          if (active >= MAX_ACTIVE_RESERVATIONS) throw new ForbiddenException('Trop de réservations en cours. Finalisez ou annulez-en une.');

          const order = await tx.order.create({
            data: {
              code: this.newCode(), raffleId: raffle.id, participantId: participant.id, currency: dto.currency, quantity: numbers.length,
              subtotal: price.subtotal, discount: price.discount, total: price.total, packId: pack?.id, promotionId: price.promotionId, reservedUntil,
            },
          });

          // Cœur anti-double-vente : un seul UPDATE conditionnel. PostgreSQL verrouille les lignes ;
          // une réservation concurrente sur un même numéro voit le statut changé et n'obtient pas le compte attendu.
          const locked = await tx.ticket.updateMany({
            where: { raffleId: raffle.id, number: { in: numbers }, status: TicketStatus.AVAILABLE },
            data: { status: TicketStatus.RESERVED, currentOrderId: order.id, reservedUntil },
          });
          if (locked.count !== numbers.length) {
            const taken = await tx.ticket.findMany({ where: { raffleId: raffle.id, number: { in: numbers }, status: { not: TicketStatus.AVAILABLE } }, select: { number: true } });
            throw new TicketsTakenError({ message: 'Certains numéros viennent d’être pris', taken: taken.map((t) => t.number) });
          }

          const tickets = await tx.ticket.findMany({ where: { currentOrderId: order.id }, select: { id: true, number: true } });
          await tx.orderItem.createMany({ data: tickets.map((t) => ({ orderId: order.id, ticketId: t.id, number: t.number, unitPrice: unitShare })) });
          await tx.notification.create({
            data: { audience: 'ADMIN', orderId: order.id, type: 'order.new', title: 'Nouvelle commande', body: `${order.code} — ${numbers.length} billet(s), ${price.total} ${dto.currency}` },
          });
          return { code: order.code, reservedUntil, numbers, currency: dto.currency, subtotal: price.subtotal, discount: price.discount, total: price.total };
        });
      } catch (e) {
        // Collision (très rare) sur le code de commande : on régénère.
        if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002' && attempt < 2) continue;
        throw e;
      }
    }
    throw new ConflictException('Réessayez dans un instant');
  }

  /** Accès participant : code de commande + téléphone, sans compte. */
  async findForParticipant(dto: OrderAccessDto) {
    const phone = this.phoneOr400(dto.phone);
    const order = await this.prisma.order.findFirst({
      where: { code: dto.code.trim().toUpperCase(), participant: { phone } },
      include: { items: { select: { number: true }, orderBy: { number: 'asc' } }, raffle: { select: { name: true, slug: true, paymentInstructions: true } } },
    });
    if (!order) throw new NotFoundException('Commande introuvable. Vérifiez le code et le numéro.');
    return order;
  }

  async accessOrder(dto: OrderAccessDto) {
    const o = await this.findForParticipant(dto);
    return {
      code: o.code, status: o.status, raffle: o.raffle, currency: o.currency, total: o.total, subtotal: o.subtotal, discount: o.discount,
      numbers: o.items.map((i) => i.number), reservedUntil: o.status === 'RESERVED' ? o.reservedUntil : null, createdAt: o.createdAt,
    };
  }

  async cancel(dto: OrderAccessDto) {
    const o = await this.findForParticipant(dto);
    await this.prisma.$transaction(async (tx) => {
      const res = await tx.order.updateMany({ where: { id: o.id, status: OrderStatus.RESERVED }, data: { status: OrderStatus.CANCELLED } });
      if (!res.count) throw new ConflictException('Seule une réservation sans preuve de paiement peut être annulée');
      await this.releaseTickets(tx, o.id);
    });
  }

  /** Libère les billets d'une commande (annulation, expiration, refus). */
  async releaseTickets(tx: Prisma.TransactionClient, orderId: string) {
    await tx.ticket.updateMany({
      where: { currentOrderId: orderId, status: { in: [TicketStatus.RESERVED, TicketStatus.PENDING_VERIFICATION] } },
      data: { status: TicketStatus.AVAILABLE, currentOrderId: null, reservedUntil: null },
    });
  }
}
