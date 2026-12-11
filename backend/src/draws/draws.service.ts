import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { WinnerNameDisplay } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { StorageService } from '../storage/storage.service';
import { CreateDrawDto } from './draws.dto';

type Actor = { adminId: string; ip?: string };

export function displayName(full: string, mode: WinnerNameDisplay) {
  if (mode === 'HIDDEN') return null;
  if (mode === 'FULL') return full;
  const parts = full.trim().split(/\s+/);
  return parts.length > 1 ? `${parts[0]} ${parts[parts.length - 1][0].toUpperCase()}.` : parts[0];
}

@Injectable()
export class DrawsService {
  constructor(private prisma: PrismaService, private audit: AuditService, private storage: StorageService) {}

  /** Enregistre un tirage effectué hors plateforme. Rien n'est public avant `publish`. */
  async create(raffleId: string, dto: CreateDrawDto, a: Actor) {
    const drawnAt = new Date(dto.drawnAt);
    if (drawnAt > new Date()) throw new BadRequestException('La date du tirage ne peut pas être dans le futur');

    return this.prisma.$transaction(async (tx) => {
      const raffle = await tx.raffle.findUnique({ where: { id: raffleId } });
      if (!raffle) throw new NotFoundException('Tombola introuvable');
      if (!['CLOSED', 'SOLD_OUT', 'DRAWN'].includes(raffle.status)) throw new ConflictException('Clôturez les ventes avant d’enregistrer un tirage');

      // Équité : aucun participant dont le paiement est en attente ne doit être exclu du tirage.
      const pending = await tx.order.count({ where: { raffleId, status: 'PENDING_VERIFICATION' } });
      if (pending) throw new ConflictException(`${pending} paiement(s) en attente de vérification : traitez-les avant le tirage`);

      const prizeIds = dto.winners.map((w) => w.prizeId);
      const numbers = dto.winners.map((w) => w.number);
      if (new Set(prizeIds).size !== prizeIds.length) throw new BadRequestException('Un même lot apparaît deux fois');
      if (!raffle.allowMultipleWins && new Set(numbers).size !== numbers.length) {
        throw new BadRequestException('Un même billet ne peut gagner qu’un lot (règlement de cette tombola)');
      }

      const prizes = await tx.prize.findMany({ where: { id: { in: prizeIds }, raffleId }, include: { winner: true } });
      if (prizes.length !== prizeIds.length) throw new BadRequestException('Lot inconnu pour cette tombola');
      const taken = prizes.filter((p) => p.winner);
      if (taken.length) throw new ConflictException(`Lot(s) déjà attribué(s) : ${taken.map((p) => p.title).join(', ')}`);

      const tickets = await tx.ticket.findMany({ where: { raffleId, number: { in: numbers } }, include: { winners: true } });
      const byNumber = new Map(tickets.map((t) => [t.number, t]));
      const errors: string[] = [];
      for (const n of new Set(numbers)) {
        const t = byNumber.get(n);
        if (!t) errors.push(`n° ${n} : n’existe pas`);
        else if (t.status !== 'SOLD') errors.push(`n° ${n} : non payé ou non confirmé`);
        else if (!raffle.allowMultipleWins && t.winners.length) errors.push(`n° ${n} : a déjà gagné un lot`);
      }
      if (errors.length) throw new BadRequestException({ message: 'Numéros gagnants refusés', errors });

      const draw = await tx.draw.create({ data: { raffleId, drawnAt, notes: dto.notes, recordedById: a.adminId } });
      await tx.winner.createMany({ data: dto.winners.map((w) => ({ drawId: draw.id, raffleId, prizeId: w.prizeId, ticketId: byNumber.get(w.number)!.id })) });
      await this.audit.log({ ...a, action: 'draw.create', entityType: 'Draw', entityId: draw.id, details: { winners: dto.winners as any } }, tx);
      return this.detail(draw.id, tx);
    });
  }

  private detail(id: string, tx = this.prisma as any) {
    return tx.draw.findUnique({
      where: { id },
      include: { recordedBy: { select: { displayName: true } }, winners: { include: { prize: true, ticket: { select: { number: true, currentOrder: { select: { code: true, participant: { select: { fullName: true, phone: true } } } } } } } } },
    });
  }

  list(raffleId: string) {
    return this.prisma.draw.findMany({ where: { raffleId }, orderBy: { createdAt: 'desc' }, select: { id: true } })
      .then((ds) => Promise.all(ds.map((d) => this.detail(d.id))));
  }

  /** Un tirage non publié peut être supprimé pour corriger une erreur de saisie. Publié, il est définitif. */
  async remove(id: string, a: Actor) {
    const res = await this.prisma.draw.deleteMany({ where: { id, publishedAt: null } });
    if (!res.count) throw new ConflictException('Tirage introuvable ou déjà publié (définitif)');
    await this.audit.log({ ...a, action: 'draw.delete', entityType: 'Draw', entityId: id });
  }

  async attachProof(id: string, file: Express.Multer.File, a: Actor) {
    const d = await this.prisma.draw.findUnique({ where: { id } });
    if (!d) throw new NotFoundException('Tirage introuvable');
    const key = await this.storage.putImage(file, `draws/${d.raffleId}`, 'public');
    await this.prisma.draw.update({ where: { id }, data: { proofKey: key } });
    await this.audit.log({ ...a, action: 'draw.proof', entityType: 'Draw', entityId: id });
    return { url: this.storage.publicUrl(key) };
  }

  async publish(id: string, a: Actor) {
    await this.prisma.$transaction(async (tx) => {
      const ok = await tx.draw.updateMany({ where: { id, publishedAt: null }, data: { publishedAt: new Date() } });
      if (!ok.count) throw new ConflictException('Tirage introuvable ou déjà publié');
      const d = await tx.draw.findUniqueOrThrow({ where: { id }, include: { raffle: true, winners: { include: { prize: true, ticket: { include: { currentOrder: true } } } } } });

      const remaining = await tx.prize.count({ where: { raffleId: d.raffleId, winner: null } });
      if (remaining === 0) await tx.raffle.update({ where: { id: d.raffleId }, data: { status: 'DRAWN' } });

      // Notifications : gagnants, puis tous les participants confirmés.
      for (const w of d.winners) {
        const o = w.ticket.currentOrder!;
        await tx.notification.create({ data: { audience: 'PARTICIPANT', participantId: o.participantId, orderId: o.id, type: 'draw.won',
          title: 'Félicitations, vous avez gagné !', body: `Votre billet n° ${w.ticket.number} remporte : ${w.prize.title}.` } });
      }
      const orders = await tx.order.findMany({ where: { raffleId: d.raffleId, status: 'CONFIRMED' }, select: { id: true, participantId: true } });
      await tx.notification.createMany({ data: orders.map((o) => ({ audience: 'PARTICIPANT' as const, participantId: o.participantId, orderId: o.id,
        type: 'results.published', title: 'Résultats publiés', body: `Les résultats de « ${d.raffle.name} » sont disponibles.` })) });
      await this.audit.log({ ...a, action: 'draw.publish', entityType: 'Draw', entityId: id }, tx);
    });
  }

  // ───── Public ─────
  async results(slug: string) {
    const r = await this.prisma.raffle.findFirst({ where: { slug, status: { notIn: ['DRAFT', 'ARCHIVED'] } } });
    if (!r) throw new NotFoundException('Tombola introuvable');
    const draws = await this.prisma.draw.findMany({
      where: { raffleId: r.id, publishedAt: { not: null } }, orderBy: { drawnAt: 'asc' },
      include: { winners: { include: { prize: true, ticket: { select: { number: true, currentOrder: { select: { participant: { select: { fullName: true } } } } } } } } },
    });
    return {
      raffle: r.name, status: r.status,
      draws: draws.map((d) => ({
        drawnAt: d.drawnAt, notes: d.notes, proofUrl: this.storage.publicUrl(d.proofKey),
        winners: d.winners.sort((x, y) => x.prize.rank - y.prize.rank).map((w) => ({
          rank: w.prize.rank, prize: w.prize.title, prizeImage: this.storage.publicUrl(w.prize.imageKey), number: w.ticket.number,
          name: displayName(w.ticket.currentOrder?.participant.fullName ?? '', r.winnerNameDisplay),
        })),
      })),
    };
  }

  /** « Mon numéro a-t-il gagné ? » — information déjà publique, aucune donnée personnelle. */
  async check(slug: string, number: number) {
    const r = await this.prisma.raffle.findFirst({ where: { slug, status: { notIn: ['DRAFT', 'ARCHIVED'] } }, select: { id: true } });
    if (!r) throw new NotFoundException('Tombola introuvable');
    const published = await this.prisma.draw.count({ where: { raffleId: r.id, publishedAt: { not: null } } });
    if (!published) return { published: false, message: 'Les résultats ne sont pas encore publiés.' };
    const wins = await this.prisma.winner.findMany({ where: { raffleId: r.id, ticket: { number }, draw: { publishedAt: { not: null } } }, include: { prize: true } });
    return wins.length
      ? { published: true, won: true, prizes: wins.map((w) => ({ rank: w.prize.rank, title: w.prize.title })) }
      : { published: true, won: false, message: `Le numéro ${number} n’est pas gagnant.` };
  }
}
