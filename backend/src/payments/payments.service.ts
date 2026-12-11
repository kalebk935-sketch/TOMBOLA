import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { OrderStatus as OS, PaymentStatus as PS, Prisma, TicketStatus as TS } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { StorageService } from '../storage/storage.service';
import { BookingService } from '../booking/booking.service';
import { normalizeDrcPhone } from '../common/phone';
import { ListPaymentsQuery, SubmitProofDto } from './payments.dto';

type Actor = { adminId: string; ip?: string };

@Injectable()
export class PaymentsService {
  constructor(private prisma: PrismaService, private audit: AuditService, private storage: StorageService, private booking: BookingService) {}

  async submitProof(dto: SubmitProofDto, file: Express.Multer.File | undefined) {
    const senderPhone = normalizeDrcPhone(dto.senderPhone);
    if (!senderPhone) throw new BadRequestException('Numéro de l’expéditeur invalide');
    const order = await this.booking.findForParticipant(dto);
    if (order.status !== OS.RESERVED) throw new ConflictException('Cette commande n’attend plus de paiement');
    if (order.reservedUntil <= new Date()) throw new ConflictException('Le délai de réservation est dépassé. Refaites une sélection.');

    const proofKey = await this.storage.putImage(file, `proofs/${order.raffleId}`, 'private');
    try {
      await this.prisma.$transaction(async (tx) => {
        // Condition sur le délai : si l'expiration passe au même instant, une seule des deux opérations gagne.
        const ok = await tx.order.updateMany({ where: { id: order.id, status: OS.RESERVED, reservedUntil: { gt: new Date() } }, data: { status: OS.PENDING_VERIFICATION } });
        if (!ok.count) throw new ConflictException('Le délai de réservation est dépassé');
        await tx.ticket.updateMany({ where: { currentOrderId: order.id, status: TS.RESERVED }, data: { status: TS.PENDING_VERIFICATION, reservedUntil: null } });
        await tx.payment.create({
          data: { orderId: order.id, operator: dto.operator, transactionRef: dto.transactionRef.trim().toUpperCase(), senderPhone, amount: dto.amount, currency: order.currency, proofKey },
        });
        const mismatch = !new Prisma.Decimal(dto.amount).equals(order.total);
        await tx.notification.create({
          data: { audience: 'ADMIN', orderId: order.id, type: 'payment.to_verify', title: 'Paiement à vérifier',
            body: `${order.code} — ${dto.amount} ${order.currency} via ${dto.operator}${mismatch ? ` ⚠ montant attendu : ${order.total}` : ''}` },
        });
      });
    } catch (e) {
      await this.storage.remove(proofKey, 'private');
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        throw new ConflictException('Cet identifiant de transaction a déjà été utilisé');
      }
      throw e;
    }
    return { status: OS.PENDING_VERIFICATION };
  }

  list(q: ListPaymentsQuery) {
    return this.prisma.payment.findMany({
      where: { status: q.status, ...(q.raffleId && { order: { raffleId: q.raffleId } }) },
      orderBy: { createdAt: 'asc' }, take: 200,
      include: { order: { select: { code: true, total: true, currency: true, quantity: true, raffle: { select: { name: true } }, participant: { select: { fullName: true, phone: true } } } },
        reviewedBy: { select: { displayName: true } } },
    });
  }

  async proofUrl(id: string) {
    const p = await this.prisma.payment.findUnique({ where: { id }, select: { proofKey: true } });
    if (!p?.proofKey) throw new NotFoundException('Preuve introuvable');
    return { url: await this.storage.signedPrivateUrl(p.proofKey) };
  }

  async approve(id: string, a: Actor) {
    await this.prisma.$transaction(async (tx) => {
      // Le passage SUBMITTED → APPROVED ne réussit qu'une fois : impossible de valider deux fois.
      const done = await tx.payment.updateMany({ where: { id, status: PS.SUBMITTED }, data: { status: PS.APPROVED, reviewedById: a.adminId, reviewedAt: new Date() } });
      if (!done.count) throw new ConflictException('Paiement déjà traité');
      const p = await tx.payment.findUniqueOrThrow({ where: { id }, include: { order: true } });
      const o = await tx.order.updateMany({ where: { id: p.orderId, status: OS.PENDING_VERIFICATION }, data: { status: OS.CONFIRMED, confirmedAt: new Date() } });
      if (!o.count) throw new ConflictException('La commande n’est plus en attente de vérification');
      const sold = await tx.ticket.updateMany({ where: { currentOrderId: p.orderId, status: TS.PENDING_VERIFICATION }, data: { status: TS.SOLD, soldAt: new Date() } });
      if (sold.count !== p.order.quantity) throw new ConflictException('Incohérence des billets : validation annulée, contactez le support technique');

      await tx.notification.create({ data: { audience: 'PARTICIPANT', participantId: p.order.participantId, orderId: p.orderId, type: 'payment.confirmed',
        title: 'Paiement confirmé', body: `Vos ${sold.count} billet(s) sont confirmés. Bonne chance !` } });
      await this.audit.log({ ...a, action: 'payment.approve', entityType: 'Payment', entityId: id, details: { order: p.order.code, ref: p.transactionRef } }, tx);

      // Arrêt automatique des ventes quand tout est vendu.
      const left = await tx.ticket.count({ where: { raffleId: p.order.raffleId, status: { not: TS.SOLD } } });
      if (left === 0) {
        await tx.raffle.updateMany({ where: { id: p.order.raffleId, status: { in: ['OPEN', 'SUSPENDED'] } }, data: { status: 'SOLD_OUT' } });
        await tx.notification.create({ data: { audience: 'ADMIN', type: 'raffle.sold_out', title: 'Tombola complète', body: 'Tous les billets sont vendus et confirmés.' } });
      }
    });
  }

  async reject(id: string, reason: string, a: Actor) {
    await this.prisma.$transaction(async (tx) => {
      const done = await tx.payment.updateMany({ where: { id, status: PS.SUBMITTED }, data: { status: PS.REJECTED, rejectionReason: reason, reviewedById: a.adminId, reviewedAt: new Date() } });
      if (!done.count) throw new ConflictException('Paiement déjà traité');
      const p = await tx.payment.findUniqueOrThrow({ where: { id }, include: { order: true } });
      await tx.order.updateMany({ where: { id: p.orderId, status: OS.PENDING_VERIFICATION }, data: { status: OS.REJECTED } });
      await this.booking.releaseTickets(tx, p.orderId);
      await tx.notification.create({ data: { audience: 'PARTICIPANT', participantId: p.order.participantId, orderId: p.orderId, type: 'payment.rejected',
        title: 'Paiement refusé', body: `Motif : ${reason}. Vos numéros ont été libérés.` } });
      await this.audit.log({ ...a, action: 'payment.reject', entityType: 'Payment', entityId: id, details: { order: p.order.code, reason } }, tx);
    });
  }
}
