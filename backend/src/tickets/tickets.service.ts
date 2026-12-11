import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import PDFDocument from 'pdfkit';
import * as QRCode from 'qrcode';
import { PrismaService } from '../prisma/prisma.service';
import { BookingService } from '../booking/booking.service';
import { OrderAccessDto } from '../booking/booking.dto';

const verifyUrl = (code: string) => `${process.env.PUBLIC_APP_URL}/verifier/${code}`;
const fmtDate = (d: Date) => d.toLocaleString('fr-FR', { timeZone: 'Africa/Kinshasa', dateStyle: 'long', timeStyle: 'short' });
const STATUS_LABEL = { CONFIRMED: 'Payé et confirmé', PENDING_VERIFICATION: 'Paiement en vérification', RESERVED: 'Réservé, en attente de paiement' } as Record<string, string>;

@Injectable()
export class TicketsService {
  constructor(private prisma: PrismaService, private booking: BookingService) {}

  private loadOrder(where: { id: string }) {
    return this.prisma.order.findUniqueOrThrow({
      where,
      include: {
        raffle: { select: { name: true } }, participant: { select: { fullName: true } },
        items: { orderBy: { number: 'asc' }, include: { ticket: { select: { verifyCode: true } } } },
      },
    });
  }

  /** Billets d'un participant (code + téléphone). */
  async forParticipant(dto: OrderAccessDto) {
    const o = await this.loadOrder({ id: (await this.booking.findForParticipant(dto)).id });
    return {
      code: o.code, status: o.status, statusLabel: STATUS_LABEL[o.status] ?? o.status, raffle: o.raffle.name, owner: o.participant.fullName,
      currency: o.currency, confirmedAt: o.confirmedAt,
      tickets: o.items.map((i) => ({ number: i.number, price: i.unitPrice, verifyUrl: o.status === 'CONFIRMED' ? verifyUrl(i.ticket.verifyCode) : null })),
    };
  }

  async pdfForParticipant(dto: OrderAccessDto) {
    const o = await this.booking.findForParticipant(dto);
    if (o.status !== 'CONFIRMED') throw new ForbiddenException('Les billets PDF sont disponibles après confirmation du paiement');
    return this.buildPdf(o.id);
  }

  async pdfForAdmin(code: string) {
    const o = await this.prisma.order.findUnique({ where: { code: code.toUpperCase() }, select: { id: true, status: true } });
    if (!o) throw new NotFoundException('Commande introuvable');
    if (o.status !== 'CONFIRMED') throw new ForbiddenException('Commande non confirmée');
    return this.buildPdf(o.id);
  }

  /** Un billet par page (format A6 paysage), avec QR code de vérification. */
  private async buildPdf(orderId: string): Promise<{ filename: string; buffer: Buffer }> {
    const o = await this.loadOrder({ id: orderId });
    const qrs = await Promise.all(o.items.map((i) => QRCode.toBuffer(verifyUrl(i.ticket.verifyCode), { margin: 1, width: 300, errorCorrectionLevel: 'M' })));

    const doc = new PDFDocument({ size: 'A6', layout: 'landscape', margin: 18, info: { Title: `Billets ${o.code}` } });
    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c));
    const done = new Promise<Buffer>((res) => doc.on('end', () => res(Buffer.concat(chunks))));
    const W = doc.page.width, H = doc.page.height;

    o.items.forEach((item, i) => {
      if (i > 0) doc.addPage();
      doc.rect(8, 8, W - 16, H - 16).lineWidth(1.5).stroke('#1f2937');
      doc.fillColor('#6b7280').font('Helvetica').fontSize(8).text('BILLET DE TOMBOLA', 20, 20);
      doc.fillColor('#111827').font('Helvetica-Bold').fontSize(13).text(o.raffle.name, 20, 32, { width: W - 160 });
      doc.font('Helvetica').fontSize(9).fillColor('#6b7280').text('Numéro', 20, 78);
      doc.font('Helvetica-Bold').fontSize(40).fillColor('#111827').text(String(item.number), 20, 90);

      const rows: [string, string][] = [
        ['Participant', o.participant.fullName],
        ['Prix', `${item.unitPrice.toFixed(2)} ${o.currency}`],
        ['Acheté le', fmtDate(o.confirmedAt ?? o.createdAt)],
        ['Statut', 'Payé et confirmé'],
        ['Commande', o.code],
      ];
      let y = 145;
      for (const [k, v] of rows) {
        doc.font('Helvetica').fontSize(8).fillColor('#6b7280').text(k, 20, y, { continued: true }).fillColor('#111827').text(`  ${v}`);
        y += 13;
      }
      doc.image(qrs[i], W - 140, 28, { width: 120 });
      doc.font('Helvetica').fontSize(7).fillColor('#6b7280').text('Scannez pour vérifier', W - 140, 152, { width: 120, align: 'center' });
    });
    doc.end();
    return { filename: `billets-${o.code}.pdf`, buffer: await done };
  }

  /** Page publique du QR code : aucune donnée personnelle. */
  async verify(verifyCode: string) {
    const t = await this.prisma.ticket.findUnique({
      where: { verifyCode },
      select: {
        number: true, status: true, soldAt: true, raffle: { select: { name: true, slug: true, status: true } },
        winners: { where: { draw: { publishedAt: { not: null } } }, select: { prize: { select: { rank: true, title: true } } } },
      },
    });
    if (!t) return { valid: false, message: 'Billet inconnu. Ce QR code n’a pas été émis par la plateforme.' };
    const base = { raffle: t.raffle.name, raffleSlug: t.raffle.slug, number: t.number };
    if (t.status === 'SOLD') {
      return { ...base, valid: true, message: 'Billet authentique, payé et confirmé.', purchasedAt: t.soldAt,
        prizes: t.winners.map((w) => w.prize) };
    }
    if (t.status === 'PENDING_VERIFICATION') return { ...base, valid: false, message: 'Paiement de ce billet en cours de vérification.' };
    return { ...base, valid: false, message: 'Ce numéro n’est attribué à personne.' };
  }
}
