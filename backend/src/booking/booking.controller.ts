import { Body, Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { BookingService } from './booking.service';
import { OrderAccessDto, ReserveDto } from './booking.dto';

@Controller()
export class BookingController {
  constructor(private s: BookingService) {}

  @Get('raffles/:slug/tickets')
  grid(@Param('slug') slug: string) { return this.s.grid(slug); }

  @Post('raffles/:slug/reservations')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  reserve(@Param('slug') slug: string, @Body() dto: ReserveDto) { return this.s.reserve(slug, dto); }

  // POST plutôt que GET : le téléphone ne doit pas apparaître dans les URL ni les journaux serveur.
  @Post('orders/access') @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  access(@Body() dto: OrderAccessDto) { return this.s.accessOrder(dto); }

  @Post('orders/cancel') @HttpCode(204)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  cancel(@Body() dto: OrderAccessDto) { return this.s.cancel(dto); }
}
