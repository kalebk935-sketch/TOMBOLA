import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, RaffleStatus as S } from '@prisma/client';
import { randomBytes } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { CreateRaffleDto, PackDto, PrizeDto, PromotionDto, SetCurrenciesDto, UpdateRaffleDto } from './raffles.dto';

type Actor = { adminId: string; ip?: string };
const EDITABLE_UNTIL_CLOSE: S[] = [S.DRAFT, S.SCHEDULED, S.OPEN, S.SUSPENDED, S.SOLD_OUT];

const slugify = (s: string) =>
  s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);

@Injectable()
export class RafflesService {
  constructor(private prisma: PrismaService, private audit: AuditService) {}

  private checkRules(d: { startsAt?: Date | null; endsAt?: Date; ticketCount?: number; minPerOrder?: number; maxPerOrder?: number }) {
    if (d.startsAt && d.endsAt && d.endsAt <= d.startsAt) throw new BadRequestException('La date de fin doit suivre la date de début');
    if (d.minPerOrder && d.maxPerOrder && d.maxPerOrder < d.minPerOrder) throw new BadRequestException('Maximum par commande inférieur au minimum');
    if (d.maxPerOrder && d.ticketCount && d.maxPerOrder > d.ticketCount) throw new BadRequestException('Maximum par commande supérieur au nombre de billets');
  }

  private async getOr404(id: string) {
    const r = await this.prisma.raffle.findUnique({ where: { id } });
    if (!r) throw new NotFoundException('Tombola introuvable');
    return r;
  }

  async create(dto: CreateRaffleDto, a: Actor) {
    const data = { ...dto, startsAt: dto.startsAt ? new Date(dto.startsAt) : null, endsAt: new Date(dto.endsAt) };
    this.checkRules({ ...data, minPerOrder: dto.minPerOrder ?? 1, maxPerOrder: dto.maxPerOrder ?? Math.min(50, dto.ticketCount) });
    const slug = `${slugify(dto.name) || 'tombola'}-${randomBytes(3).toString('hex')}`;
    const raffle = await this.prisma.raffle.create({ data: { ...data, slug } });
    await this.audit.log({ ...a, action: 'raffle.create', entityType: 'Raffle', entityId: raffle.id, details: { name: dto.name } });
    return raffle;
  }

  async update(id: string, dto: UpdateRaffleDto, a: Actor) {
    const r = await this.getOr404(id);
    if (!EDITABLE_UNTIL_CLOSE.includes(r.status)) throw new ConflictException('Tombola clôturée : modification impossible');
    if (r.status !== S.DRAFT && (dto.ticketCount !== undefined || dto.firstNumber !== undefined)) {
      throw new ConflictException('Le nombre et la numérotation des billets sont figés après publication');
    }
    const data: Prisma.RaffleUpdateInput = {
      ...dto,
      ...(dto.startsAt !== undefined && { startsAt: new Date(dto.startsAt) }),
      ...(dto.endsAt !== undefined && { endsAt: new Date(dto.endsAt) }),
    };
    this.checkRules({
      startsAt: dto.startsAt ? new Date(dto.startsAt) : r.startsAt, endsAt: dto.endsAt ? new Date(dto.endsAt) : r.endsAt ?? undefined,
      ticketCount: dto.ticketCount ?? r.ticketCount, minPerOrder: dto.minPerOrder ?? r.minPerOrder, maxPerOrder: dto.maxPerOrder ?? r.maxPerOrder,
    });
    const updated = await this.prisma.raffle.update({ where: { id }, data });
    await this.audit.log({ ...a, action: 'raffle.update', entityType: 'Raffle', entityId: id, details: { fields: Object.keys(dto) } });
    return updated;
  }

  /** Publication : vérifie la configuration puis génère tous les billets. */
  async publish(id: string, a: Actor) {
    return this.prisma.$transaction(async (tx) => {
      const r = await tx.raffle.findUnique({ where: { id }, include: { currencies: true, prizes: true } });
      if (!r) throw new NotFoundException('Tombola introuvable');
      if (r.status !== S.DRAFT) throw new ConflictException('Seul un brouillon peut être publié');
      if (!r.currencies.some((c) => c.enabled)) throw new BadRequestException('Activez au moins une devise avec un prix');
      if (r.prizes.length === 0) throw new BadRequestException('Ajoutez au moins un lot');
      if (!r.endsAt || r.endsAt <= new Date()) throw new BadRequestException('La date de fin doit être dans le futur');

      for (let i = 0; i < r.ticketCount; i += 5000) {
        const n = Math.min(5000, r.ticketCount - i);
        await tx.ticket.createMany({
          data: Array.from({ length: n }, (_, k) => ({
            raffleId: id, number: r.firstNumber + i + k, verifyCode: randomBytes(9).toString('base64url'),
          })),
        });
      }
      const status = r.startsAt && r.startsAt > new Date() ? S.SCHEDULED : S.OPEN;
      await tx.raffle.update({ where: { id }, data: { status } });
      await this.audit.log({ ...a, action: 'raffle.publish', entityType: 'Raffle', entityId: id, details: { status, tickets: r.ticketCount } }, tx);
      return { status };
    }, { timeout: 120_000 });
  }

  /** Transition atomique : échoue si un autre admin ou le planificateur a changé l'état entre-temps. */
  async transition(id: string, from: S[], to: S, action: string, a: Actor | null, extra: Prisma.RaffleUpdateManyMutationInput = {}) {
    const res = await this.prisma.raffle.updateMany({ where: { id, status: { in: from } }, data: { status: to, ...extra } });
    if (res.count === 0) throw new ConflictException('Action impossible dans l’état actuel de la tombola');
    await this.audit.log({ adminId: a?.adminId, ip: a?.ip, action, entityType: 'Raffle', entityId: id });
  }

  suspend = (id: string, a: Actor) => this.transition(id, [S.OPEN], S.SUSPENDED, 'raffle.suspend', a);
  close = (id: string, a: Actor) =>
    this.transition(id, [S.SCHEDULED, S.OPEN, S.SUSPENDED, S.SOLD_OUT], S.CLOSED, 'raffle.close', a, { closedAt: new Date() });
  archive = (id: string, a: Actor) =>
    this.transition(id, [S.CLOSED, S.DRAWN], S.ARCHIVED, 'raffle.archive', a, { archivedAt: new Date() });

  async resume(id: string, a: Actor) {
    const r = await this.getOr404(id);
    if (r.endsAt && r.endsAt <= new Date()) throw new ConflictException('Date de fin dépassée : prolongez-la avant de reprendre');
    return this.transition(id, [S.SUSPENDED], S.OPEN, 'raffle.resume', a);
  }

  async remove(id: string, a: Actor) {
    const res = await this.prisma.raffle.deleteMany({ where: { id, status: S.DRAFT } });
    if (res.count === 0) throw new ConflictException('Seul un brouillon peut être supprimé ; archivez les autres tombolas');
    await this.audit.log({ ...a, action: 'raffle.delete', entityType: 'Raffle', entityId: id });
  }

  async setCurrencies(id: string, dto: SetCurrenciesDto, a: Actor) {
    const r = await this.getOr404(id);
    if (!EDITABLE_UNTIL_CLOSE.includes(r.status)) throw new ConflictException('Tombola clôturée');
    await this.prisma.$transaction(dto.items.map((c) =>
      this.prisma.raffleCurrency.upsert({
        where: { raffleId_currency: { raffleId: id, currency: c.currency } },
        create: { raffleId: id, ...c }, update: { enabled: c.enabled, unitPrice: c.unitPrice },
      })));
    await this.audit.log({ ...a, action: 'raffle.currencies', entityType: 'Raffle', entityId: id, details: dto.items as any });
  }

  async addPrize(id: string, dto: PrizeDto, a: Actor) {
    await this.getOr404(id);
    try {
      const p = await this.prisma.prize.create({ data: { raffleId: id, ...dto } });
      await this.audit.log({ ...a, action: 'prize.create', entityType: 'Prize', entityId: p.id });
      return p;
    } catch (e) {
      if ((e as any).code === 'P2002') throw new ConflictException('Un lot existe déjà à ce rang');
      throw e;
    }
  }

  async removePrize(id: string, prizeId: string, a: Actor) {
    if (await this.prisma.winner.findUnique({ where: { prizeId } })) throw new ConflictException('Ce lot a déjà un gagnant');
    const res = await this.prisma.prize.deleteMany({ where: { id: prizeId, raffleId: id } });
    if (!res.count) throw new NotFoundException('Lot introuvable');
    await this.audit.log({ ...a, action: 'prize.delete', entityType: 'Prize', entityId: prizeId });
  }

  async addPack(id: string, dto: PackDto, a: Actor) {
    const r = await this.getOr404(id);
    if (dto.quantity > r.maxPerOrder) throw new BadRequestException('Le pack dépasse le maximum par commande');
    const p = await this.prisma.pricePack.create({ data: { raffleId: id, ...dto, startsAt: dto.startsAt && new Date(dto.startsAt), endsAt: dto.endsAt && new Date(dto.endsAt) } });
    await this.audit.log({ ...a, action: 'pack.create', entityType: 'PricePack', entityId: p.id });
    return p;
  }

  async addPromotion(id: string, dto: PromotionDto, a: Actor) {
    await this.getOr404(id);
    const v = Number(dto.value);
    if (dto.discountType === 'PERCENT' && (v <= 0 || v >= 100)) throw new BadRequestException('Pourcentage entre 0 et 100');
    if (new Date(dto.endsAt) <= new Date(dto.startsAt)) throw new BadRequestException('Fin de promotion avant le début');
    const p = await this.prisma.promotion.create({ data: { raffleId: id, ...dto, startsAt: new Date(dto.startsAt), endsAt: new Date(dto.endsAt) } });
    await this.audit.log({ ...a, action: 'promotion.create', entityType: 'Promotion', entityId: p.id });
    return p;
  }

  /** Packs et promotions déjà utilisés ne sont jamais supprimés, seulement désactivés. */
  async deactivate(kind: 'pack' | 'promotion', id: string, itemId: string, a: Actor) {
    const model: any = kind === 'pack' ? this.prisma.pricePack : this.prisma.promotion;
    const res = await model.updateMany({ where: { id: itemId, raffleId: id }, data: { active: false } });
    if (!res.count) throw new NotFoundException('Élément introuvable');
    await this.audit.log({ ...a, action: `${kind}.deactivate`, entityType: kind, entityId: itemId });
  }

  listAdmin() {
    return this.prisma.raffle.findMany({ orderBy: { createdAt: 'desc' }, include: { _count: { select: { orders: true, prizes: true } } } });
  }

  getAdmin(id: string) {
    return this.prisma.raffle.findUnique({ where: { id }, include: { currencies: true, prizes: { orderBy: { rank: 'asc' } }, packs: true, promotions: true } })
      .then((r) => r ?? Promise.reject(new NotFoundException('Tombola introuvable')));
  }

  // ───── Public : jamais de brouillon ni d'archive ─────
  listPublic() {
    return this.prisma.raffle.findMany({
      where: { status: { in: [S.SCHEDULED, S.OPEN, S.SUSPENDED, S.SOLD_OUT, S.CLOSED, S.DRAWN] } },
      select: { slug: true, name: true, status: true, startsAt: true, endsAt: true, imageKey: true, ticketCount: true },
      orderBy: { endsAt: 'asc' },
    });
  }

  async getPublic(slug: string) {
    const now = new Date();
    const r = await this.prisma.raffle.findFirst({
      where: { slug, status: { notIn: [S.DRAFT, S.ARCHIVED] } },
      select: {
        id: true, slug: true, name: true, description: true, rules: true, paymentInstructions: true, status: true, startsAt: true, endsAt: true,
        imageKey: true, bannerKey: true, logoKey: true, ticketCount: true, firstNumber: true, minPerOrder: true, maxPerOrder: true,
        currencies: { where: { enabled: true }, select: { currency: true, unitPrice: true } },
        prizes: { orderBy: { rank: 'asc' }, select: { rank: true, title: true, description: true, imageKey: true } },
        packs: { where: { active: true, OR: [{ endsAt: null }, { endsAt: { gt: now } }] }, select: { id: true, name: true, quantity: true, currency: true, price: true } },
        promotions: { where: { active: true, startsAt: { lte: now }, endsAt: { gt: now } }, select: { id: true, name: true, currency: true, discountType: true, value: true, endsAt: true } },
      },
    });
    if (!r) throw new NotFoundException('Tombola introuvable');
    const available = await this.prisma.ticket.count({ where: { raffleId: r.id, status: 'AVAILABLE' } });
    const { id, ...pub } = r;
    return { ...pub, availableTickets: available };
  }
}
