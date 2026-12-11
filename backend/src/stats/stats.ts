import { Body, Controller, Delete, Get, HttpCode, Injectable, Module, NotFoundException, Param, Post, Req, Res, UseGuards } from '@nestjs/common';
import { Currency, Prisma } from '@prisma/client';
import { IsDateString, IsEnum, IsString, Length, Matches } from 'class-validator';
import ExcelJS from 'exceljs';
import PDFDocument from 'pdfkit';
import { Request, Response } from 'express';
import { AdminGuard, CurrentAdmin } from '../auth/admin.guard';
import { AuthModule } from '../auth/auth.module';
import { SessionAdmin } from '../auth/auth.service';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';

export class ExpenseDto {
  @IsString() @Length(2, 150) label: string;
  @Matches(/^\d{1,12}(\.\d{1,2})?$/) amount: string;
  @IsEnum(Currency) currency: Currency;
  @IsDateString() spentAt: string;
}

const D = Prisma.Decimal;
type Money = Record<string, Prisma.Decimal>; // par devise, jamais additionnées entre elles
const add = (m: Money, cur: string, v: Prisma.Decimal | null) => { m[cur] = (m[cur] ?? new D(0)).plus(v ?? 0); };
const fmt = (m: Money) => Object.entries(m).map(([c, v]) => `${v.toFixed(2)} ${c}`).join(' | ') || '0';

@Injectable()
export class StatsService {
  constructor(private prisma: PrismaService, private audit: AuditService) {}

  async raffle(id: string) {
    const r = await this.prisma.raffle.findUnique({ where: { id }, select: { id: true, name: true, status: true, ticketCount: true } });
    if (!r) throw new NotFoundException('Tombola introuvable');
    const [tickets, orders, ops, expenses, participants, progression] = await Promise.all([
      this.prisma.ticket.groupBy({ by: ['status'], where: { raffleId: id }, _count: true }),
      this.prisma.order.groupBy({ by: ['status', 'currency'], where: { raffleId: id }, _count: true, _sum: { total: true } }),
      this.prisma.payment.groupBy({ by: ['operator', 'currency'], where: { status: 'APPROVED', order: { raffleId: id } }, _sum: { amount: true }, _count: true }),
      this.prisma.expense.groupBy({ by: ['currency'], where: { raffleId: id }, _sum: { amount: true } }),
      this.prisma.order.findMany({ where: { raffleId: id, status: 'CONFIRMED' }, distinct: ['participantId'], select: { participantId: true } }),
      this.prisma.$queryRaw<{ day: Date; currency: string; tickets: number; amount: Prisma.Decimal }[]>`
        SELECT (o."confirmedAt" AT TIME ZONE 'Africa/Kinshasa')::date AS day, o.currency::text AS currency,
               SUM(o.quantity)::int AS tickets, SUM(o.total) AS amount
        FROM "Order" o WHERE o."raffleId" = ${id} AND o.status = 'CONFIRMED' GROUP BY 1, 2 ORDER BY 1`,
    ]);
    const t = Object.fromEntries(tickets.map((x) => [x.status, x._count]));
    const confirmed: Money = {}, pending: Money = {}, rejected: Money = {}, spent: Money = {}, profit: Money = {};
    for (const o of orders) {
      if (o.status === 'CONFIRMED') add(confirmed, o.currency, o._sum.total);
      if (o.status === 'PENDING_VERIFICATION') add(pending, o.currency, o._sum.total);
      if (o.status === 'REJECTED') add(rejected, o.currency, o._sum.total);
    }
    for (const e of expenses) add(spent, e.currency, e._sum.amount);
    for (const c of new Set([...Object.keys(confirmed), ...Object.keys(spent)])) profit[c] = (confirmed[c] ?? new D(0)).minus(spent[c] ?? 0);
    return {
      raffle: r,
      tickets: { total: r.ticketCount, sold: t.SOLD ?? 0, pending: t.PENDING_VERIFICATION ?? 0, reserved: t.RESERVED ?? 0, available: t.AVAILABLE ?? 0 },
      participants: participants.length,
      orders: orders.reduce((acc, o) => ({ ...acc, [o.status]: (acc[o.status] ?? 0) + o._count }), {} as Record<string, number>),
      money: { confirmed, pending, rejected, expenses: spent, estimatedProfit: profit },
      byOperator: ops.map((o) => ({ operator: o.operator, currency: o.currency, count: o._count, amount: o._sum.amount })),
      progression,
    };
  }

  async overview() {
    const raffles = await this.prisma.raffle.findMany({ where: { status: { not: 'DRAFT' } }, select: { id: true }, orderBy: { createdAt: 'desc' } });
    const items = await Promise.all(raffles.map((r) => this.raffle(r.id)));
    const total: Money = {}, profit: Money = {};
    for (const s of items) {
      for (const [c, v] of Object.entries(s.money.confirmed)) add(total, c, v);
      for (const [c, v] of Object.entries(s.money.estimatedProfit)) add(profit, c, v);
    }
    return { raffles: items, totals: { confirmed: total, estimatedProfit: profit } };
  }

  listExpenses = (raffleId: string) => this.prisma.expense.findMany({ where: { raffleId }, orderBy: { spentAt: 'desc' }, include: { createdBy: { select: { displayName: true } } } });

  async addExpense(raffleId: string, d: ExpenseDto, adminId: string, ip?: string) {
    const e = await this.prisma.expense.create({ data: { raffleId, ...d, spentAt: new Date(d.spentAt), createdById: adminId } });
    await this.audit.log({ adminId, ip, action: 'expense.create', entityType: 'Expense', entityId: e.id, details: { ...d } });
    return e;
  }

  async removeExpense(id: string, adminId: string, ip?: string) {
    const e = await this.prisma.expense.delete({ where: { id } }).catch(() => null);
    if (!e) throw new NotFoundException('Dépense introuvable');
    await this.audit.log({ adminId, ip, action: 'expense.delete', entityType: 'Expense', entityId: id, details: { label: e.label, amount: e.amount.toString(), currency: e.currency } });
  }

  async excel(raffleId?: string) {
    const data = raffleId ? { raffles: [await this.raffle(raffleId)] } : await this.overview();
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Synthèse');
    ws.columns = [{ header: 'Tombola', width: 30 }, { header: 'Statut', width: 12 }, { header: 'Billets', width: 9 }, { header: 'Vendus', width: 9 },
      { header: 'Dispo.', width: 9 }, { header: 'Participants', width: 12 }, { header: 'Devise', width: 8 }, { header: 'Confirmé', width: 14 },
      { header: 'En attente', width: 14 }, { header: 'Dépenses', width: 14 }, { header: 'Bénéfice estimé', width: 16 }];
    ws.getRow(1).font = { bold: true };
    for (const s of data.raffles) {
      const curs = new Set([...Object.keys(s.money.confirmed), ...Object.keys(s.money.pending), ...Object.keys(s.money.expenses)]);
      for (const c of curs.size ? curs : new Set(['-'])) {
        const n = (m: Money) => Number(m[c] ?? 0);
        ws.addRow([s.raffle.name, s.raffle.status, s.tickets.total, s.tickets.sold, s.tickets.available, s.participants, c,
          n(s.money.confirmed), n(s.money.pending), n(s.money.expenses), n(s.money.estimatedProfit)]);
      }
    }
    const ops = wb.addWorksheet('Par opérateur');
    ops.addRow(['Tombola', 'Opérateur', 'Devise', 'Paiements', 'Montant']).font = { bold: true };
    for (const s of data.raffles) for (const o of s.byOperator) ops.addRow([s.raffle.name, o.operator, o.currency, o.count, Number(o.amount ?? 0)]);
    return Buffer.from(await wb.xlsx.writeBuffer());
  }

  async pdf(raffleId?: string): Promise<Buffer> {
    const data = raffleId ? { raffles: [await this.raffle(raffleId)] } : await this.overview();
    const doc = new PDFDocument({ size: 'A4', margin: 40 });
    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c));
    const done = new Promise<Buffer>((res) => doc.on('end', () => res(Buffer.concat(chunks))));
    doc.font('Helvetica-Bold').fontSize(16).text(raffleId ? 'Rapport de tombola' : 'Rapport général');
    doc.font('Helvetica').fontSize(9).fillColor('#666').text(`Généré le ${new Date().toLocaleString('fr-FR', { timeZone: 'Africa/Kinshasa' })}`).moveDown();
    for (const s of data.raffles) {
      doc.fillColor('#000').font('Helvetica-Bold').fontSize(12).text(`${s.raffle.name} (${s.raffle.status})`);
      doc.font('Helvetica').fontSize(10)
        .text(`Billets : ${s.tickets.sold} vendus / ${s.tickets.total} — ${s.tickets.available} disponibles — ${s.tickets.pending} en vérification`)
        .text(`Participants : ${s.participants}`)
        .text(`Confirmé : ${fmt(s.money.confirmed)}`).text(`En attente : ${fmt(s.money.pending)}`).text(`Refusé : ${fmt(s.money.rejected)}`)
        .text(`Dépenses : ${fmt(s.money.expenses)}`).text(`Bénéfice estimé : ${fmt(s.money.estimatedProfit)}`);
      for (const o of s.byOperator) doc.text(`  • ${o.operator} : ${o.count} paiement(s), ${new D(o.amount ?? 0).toFixed(2)} ${o.currency}`);
      doc.moveDown();
    }
    doc.end();
    return done;
  }
}

const send = (res: Response, buf: Buffer, name: string, type: string) => {
  res.set({ 'Content-Type': type, 'Content-Disposition': `attachment; filename="${name}"`, 'Cache-Control': 'no-store' });
  res.end(buf);
};
const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

@Controller('admin')
@UseGuards(AdminGuard)
export class StatsController {
  constructor(private s: StatsService) {}

  @Get('stats') overview() { return this.s.overview(); }
  @Get('stats/raffles/:id') raffle(@Param('id') id: string) { return this.s.raffle(id); }

  @Get('raffles/:id/expenses') expenses(@Param('id') id: string) { return this.s.listExpenses(id); }
  @Post('raffles/:id/expenses') addExpense(@Param('id') id: string, @Body() d: ExpenseDto, @CurrentAdmin() a: SessionAdmin, @Req() q: Request) { return this.s.addExpense(id, d, a.id, q.ip); }
  @Delete('expenses/:id') @HttpCode(204) delExpense(@Param('id') id: string, @CurrentAdmin() a: SessionAdmin, @Req() q: Request) { return this.s.removeExpense(id, a.id, q.ip); }

  @Get('reports/general.xlsx') async gx(@Res() r: Response) { send(r, await this.s.excel(), 'rapport-general.xlsx', XLSX); }
  @Get('reports/general.pdf') async gp(@Res() r: Response) { send(r, await this.s.pdf(), 'rapport-general.pdf', 'application/pdf'); }
  @Get('reports/raffles/:id/xlsx') async rx(@Param('id') id: string, @Res() r: Response) { send(r, await this.s.excel(id), `rapport-${id}.xlsx`, XLSX); }
  @Get('reports/raffles/:id/pdf') async rp(@Param('id') id: string, @Res() r: Response) { send(r, await this.s.pdf(id), `rapport-${id}.pdf`, 'application/pdf'); }
}

@Module({ imports: [AuthModule], controllers: [StatsController], providers: [StatsService] })
export class StatsModule {}
