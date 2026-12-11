import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { BookingModule } from '../booking/booking.module';
import { TicketsService } from './tickets.service';
import { TicketsController } from './tickets.controller';

@Module({ imports: [AuthModule, BookingModule], controllers: [TicketsController], providers: [TicketsService] })
export class TicketsModule {}
