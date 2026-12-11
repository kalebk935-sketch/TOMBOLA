import { Body, Controller, Get, HttpCode, Param, Post, Res, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { Response } from 'express';
import { AdminGuard } from '../auth/admin.guard';
import { OrderAccessDto } from '../booking/booking.dto';
import { TicketsService } from './tickets.service';

const sendPdf = (res: Response, f: { filename: string; buffer: Buffer }) => {
  res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="${f.filename}"`, 'Cache-Control': 'no-store' });
  res.end(f.buffer);
};

@Controller()
export class TicketsController {
  constructor(private s: TicketsService) {}

  @Post('orders/tickets') @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  mine(@Body() dto: OrderAccessDto) { return this.s.forParticipant(dto); }

  @Post('orders/tickets/pdf') @HttpCode(200)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  async pdf(@Body() dto: OrderAccessDto, @Res() res: Response) { sendPdf(res, await this.s.pdfForParticipant(dto)); }

  @Get('verify/:code')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  verify(@Param('code') code: string) { return this.s.verify(code); }

  @Get('admin/orders/:code/tickets.pdf') @UseGuards(AdminGuard)
  async adminPdf(@Param('code') code: string, @Res() res: Response) { sendPdf(res, await this.s.pdfForAdmin(code)); }
}
